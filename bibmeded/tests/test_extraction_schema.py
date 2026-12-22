import pytest
from pydantic import ValidationError

from bibmeded.schemas.extraction import ExtractionRequest, strict_loads, validate_candidates


ABSTRACT = "  🩺 24 residents completed a survey.\r\nConfidence did not improve (p < 0.05).  "
POPULATION = {"field": "population", "value": "24 residents", "passage": "🩺 24 residents"}


def finding(text):
    return {"field": "finding", "value": text, "passage": text}


@pytest.mark.parametrize("data", [
    b"{}\xff", "{}".encode("utf-16"), b'{"a":1, "\\u0061":2}', '{"x":[{"k":true,"k":false}]}',
    "NaN", "[Infinity]", "-Infinity", '{"a":1e309}', "{}{}", "{", "[" * 2000,
])
def test_invalid_or_ambiguous_json(data):
    with pytest.raises(ValueError, match="Invalid JSON"):
        strict_loads(data)


def test_wire_decode_preserves_exact_unicode_whitespace_and_id():
    raw = b'{"recordId":"50.10000","abstract":"  \\ud83e\\ude7a 24 residents\\r\\n"}'
    request = ExtractionRequest.model_validate(strict_loads(raw))
    assert request.abstract == "  🩺 24 residents\r\n"
    assert request.record_id == "50.10000"
    result = validate_candidates(request, strict_loads('{"suggestions":[]}'))
    assert result.model_dump(by_alias=True) == {"recordId": "50.10000", "suggestions": []}


@pytest.mark.parametrize("record_id", [
    "0.1", "51.1", "01.1", "1.0", "1.01", "1.10001", "1.1.1", "1.１", "1.1\n", " 1.1", 1.1, None,
])
def test_id_is_a_canonical_bounded_pair(record_id):
    with pytest.raises(ValidationError):
        ExtractionRequest(recordId=record_id, abstract=ABSTRACT)


@pytest.mark.parametrize("invalid", [
    {"record_id": "1.1", "abstract": ABSTRACT},
    {"recordId": "1.1", "abstract": ABSTRACT, "notes": []},
    {"recordId": "1.1"},
    *({"recordId": "1.1", "abstract": value} for value in [
        " ", "\ufeff\t\r\n", "a\x00b", "\ud800", "x\udfff", False, None, ["text"],
    ]),
])
def test_invalid_request(invalid):
    with pytest.raises(ValidationError):
        ExtractionRequest.model_validate(invalid)


def test_limits_count_utf16_code_units():
    span = "🩺" * 500
    request = ExtractionRequest(recordId="49.9999", abstract=span * 100)
    with pytest.raises(ValidationError):
        ExtractionRequest(recordId="49.9999", abstract=request.abstract + "x")
    result = validate_candidates(request, {"suggestions": [finding(span + "🩺"), finding(span)]})
    assert [s.passage for s in result.suggestions] == [span]


@pytest.mark.parametrize("raw", [
    None, [], {}, {"suggestions": None}, {"suggestions": {}}, {"suggestions": [POPULATION] * 11},
    {"recordId": "1.1", "suggestions": []}, {"suggestions": [], "approval": True},
])
def test_invalid_provider_envelopes_fail_as_a_unit(raw):
    with pytest.raises(ValueError):
        validate_candidates(ExtractionRequest(recordId="1.1", abstract=ABSTRACT), raw)


@pytest.mark.parametrize("bad", [
    None, [], {}, {**POPULATION, "id": "generated"}, {**POPULATION, "approved": True},
    {**POPULATION, "start": 2}, {**POPULATION, "field": ["methods"]},
    {**POPULATION, "field": "notes"}, {**POPULATION, "value": 24}, {**POPULATION, "value": " "},
    {**POPULATION, "value": "24 students"}, {**POPULATION, "value": "survey"},
    {**POPULATION, "passage": "24 Residents"}, {**POPULATION, "passage": "24  residents"},
    {**POPULATION, "passage": "24 residents!"}, {**POPULATION, "passage": "  "},
    finding("\ud800"), {**finding("Confidence did not improve"), "value": "Confidence improved"},
])
def test_invalid_items_are_skipped_without_suppressing_valid_entries(bad):
    request = ExtractionRequest(recordId="1.1", abstract=ABSTRACT)
    response = validate_candidates(request, {"suggestions": [bad, POPULATION]})
    assert response.model_dump(by_alias=True) == {"recordId": "1.1", "suggestions": [POPULATION]}


@pytest.mark.parametrize("text", ["<em>study</em>", "<img src=x>", "<!-- hidden -->", "a\x1bb", "a\u202eb"])
def test_reject_markup_and_controls_even_if_present_in_source(text):
    request = ExtractionRequest(recordId="1.1", abstract=text)
    assert not validate_candidates(request, {"suggestions": [finding(text)]}).suggestions


def test_supporting_passages_are_exact_and_only_original_fields_pass_through():
    request = ExtractionRequest(recordId="5.3", abstract=ABSTRACT)
    suggestions = [
        {"field": "methods", "value": "survey", "passage": "completed a survey.\r\n"},
        POPULATION,
        {"field": "outcome", "value": "Confidence", "passage": "Confidence did not improve"},
        finding("Confidence did not improve (p < 0.05)."),
    ]
    response = validate_candidates(request, {"suggestions": suggestions})
    assert response.model_dump(by_alias=True) == {"recordId": "5.3", "suggestions": suggestions}


@pytest.mark.parametrize("field", ["outcome", "finding"])
def test_duplicate_fields_and_repeated_values_do_not_take_a_slot(field):
    alternatives = ["Résumé A", "RE\u0301SUME\u0301   a", "B", "C", "D"]
    request = ExtractionRequest(recordId="1.1", abstract=ABSTRACT + " ".join(alternatives))
    entries = [{"field": field, "value": text, "passage": text} for text in alternatives]
    response = validate_candidates(request, {"suggestions": [POPULATION, *entries]})
    assert [item.value for item in response.suggestions] == ["24 residents", "Résumé A", "B", "C"]
    response = validate_candidates(request, {"suggestions": [POPULATION, {**POPULATION, "value": "residents"}]})
    assert [item.value for item in response.suggestions] == ["24 residents"]


@pytest.mark.parametrize("field", ["finding", "conclusion", "reported", "planned"])
def test_shortened_value_cannot_drop_a_negation_from_its_passage(field):
    sentence = "There was no evidence that performance improved."
    request = ExtractionRequest(recordId="1.1", abstract=sentence)
    raw = {"suggestions": [{"field": field, "passage": sentence, "value": "performance improved."}]}
    assert validate_candidates(request, raw).suggestions[0].value == sentence


@pytest.mark.parametrize("field", ["methods", "population", "reported", "planned", "conclusion"])
def test_single_entry_fields_keep_only_first_supported_value(field):
    request = ExtractionRequest(recordId="1.1", abstract="First sentence. Second sentence.")
    raw = {"suggestions": [{"field": field, "passage": text, "value": text}
                           for text in ["Unsupported.", "First sentence.", "Second sentence."]]}
    response = validate_candidates(request, raw)
    assert [item.value for item in response.suggestions] == ["First sentence."]


@pytest.mark.parametrize("conflict", [True, False])
@pytest.mark.parametrize("reverse", [True, False])
def test_planned_study_never_offers_results_or_conflicting_status(conflict, reverse):
    plan = "This protocol describes a future trial."
    measure = "Raters will assess communication after training."
    prior = "Earlier work found that 80% succeeded."
    request = ExtractionRequest(recordId="1.1", abstract=" ".join([plan, measure, prior]))
    entries = [
        finding(prior),
        {"field": "conclusion", "value": prior, "passage": prior},
        {"field": "outcome", "value": measure, "passage": measure},
        {"field": "planned", "value": plan, "passage": plan},
    ]
    if conflict:
        entries.append({"field": "reported", "value": prior, "passage": prior})
    if reverse:
        entries.reverse()
    result = validate_candidates(request, {"suggestions": entries})
    expected = {"outcome": measure} if conflict else {"outcome": measure, "planned": plan}
    assert {s.field: s.value for s in result.suggestions} == expected


def test_unverified_status_or_conclusion_does_not_affect_supported_results():
    sentence = "Of 40 students, 32 passed."
    request = ExtractionRequest(recordId="1.1", abstract=sentence)
    raw = {"suggestions": [
        {"field": "planned", "value": "planned", "passage": sentence},
        {"field": "reported", "value": "reported", "passage": sentence},
        {"field": "conclusion", "value": "All passed.", "passage": "All passed."},
        finding(sentence),
    ]}
    assert validate_candidates(request, raw).model_dump()["suggestions"] == [finding(sentence)]
