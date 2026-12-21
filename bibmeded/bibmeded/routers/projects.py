import logging

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from bibmeded.database import get_db
from bibmeded.models import SearchProject
from bibmeded.schemas.project import ProjectCreate, ProjectResponse, ProjectUpdate
from bibmeded.schemas.reference_import import ReferenceImport
from bibmeded.services.reference_import import import_project
from bibmeded.services.sample_project import get_or_create_sample_project

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/projects", tags=["projects"])

@router.post("", status_code=201, response_model=ProjectResponse)
def create_project(body: ProjectCreate, db: Session = Depends(get_db)):
    project = SearchProject(**body.model_dump())
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@router.post("/import", status_code=201, response_model=ProjectResponse)
def create_imported_project(body: ReferenceImport, db: Session = Depends(get_db)) -> ProjectResponse:
    """Create one project from parsed references. No database search is performed."""
    try:
        project = import_project(db, body)
        response = ProjectResponse.model_validate(project)
        db.commit()
        return response
    except Exception:
        db.rollback()
        raise


@router.post(
    "/sample",
    status_code=201,
    response_model=ProjectResponse,
    responses={
        200: {
            "model": ProjectResponse,
            "description": "Existing bundled sample project",
        }
    },
)
def create_bundled_sample_project(response: Response, db: Session = Depends(get_db)):
    project, created = get_or_create_sample_project(db)
    if not created:
        response.status_code = 200
    return project

@router.get("", response_model=list[ProjectResponse])
def list_projects(db: Session = Depends(get_db)):
    return db.query(SearchProject).order_by(SearchProject.created_at.desc()).all()

@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(project_id: int, db: Session = Depends(get_db)):
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(project_id: int, body: ProjectUpdate, db: Session = Depends(get_db)):
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    db.commit()
    db.refresh(project)
    return project

@router.delete("/{project_id}", status_code=204)
def delete_project(project_id: int, db: Session = Depends(get_db)):
    project = db.get(SearchProject, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(project)
    db.commit()
