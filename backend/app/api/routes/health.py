from fastapi import APIRouter

router = APIRouter(tags=["Health"])

@router.get("/health")
def health_check():
    return {"status": "online", "service": "gods-eye-backend", "version": "0.0.1"}
