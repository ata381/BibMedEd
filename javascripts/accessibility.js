function labelSearchDialog() {
  const searchDialog = document.querySelector(
    '[data-md-component="search"][role="dialog"]',
  );

  if (searchDialog && !searchDialog.hasAttribute("aria-label")) {
    searchDialog.setAttribute("aria-label", "Search documentation");
  }
}

labelSearchDialog();

// Preserve links to the guide's original sections on the documentation home page.
function followGuideBookmark() {
  const fragment = location.hash.slice(1);
  if (document.querySelector(".review-home") && /^[a-z0-9-]+$/.test(fragment) &&
      !document.getElementById(fragment)) {
    location.replace(new URL("guide/#" + fragment, location.href));
  }
}

followGuideBookmark();
window.addEventListener("hashchange", followGuideBookmark);
