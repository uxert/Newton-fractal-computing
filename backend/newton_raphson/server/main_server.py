try:
    import fastapi
    import uvicorn
except ImportError:
    raise ImportError("Install requirements/http-server to run FastAPI webserver")

import os
from contextlib import asynccontextmanager
from typing import (
    Annotated,
    cast,
)

import numpy as np
from fastapi import (
    FastAPI,
    HTTPException,
    Path,
    Query,
    Request,
)
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import StreamingResponse

from ..compute.data_models import Task
from ..compute.entrypoints import EntrypointsManager
from ..compute.utils import (
    get_zxy_complex_space_offset,
    produce_png_buffer_from_rcm,
)


# Keep in sync with LIMITS in the frontend's constants.ts
MAX_N = 800
MAX_ITERATIONS = 150
MAX_ZOOM = 30
MAX_COEFFICIENTS = 11  # degree 10


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.epm = EntrypointsManager()
    app.state.epm.spawn_local_workers_pool(int(os.getenv("WORKERS", "4")))

    yield
    app.state.epm.kill_all_workers()

app = FastAPI(lifespan=lifespan)
# The frontend is served from a different origin and needs CORS to read the health check
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"])

#  bare app.state doesn't support typing
def get_entrypoints_manager(request: Request) -> EntrypointsManager:
    return cast(EntrypointsManager, request.app.state.epm)

@app.get("/")
def read_root():
    return {"Hello": "World"}

@app.get("/api/health")
async def health():
    return {"status": "ok"}

@app.get("/api/tiles/{z}/{x}/{y}.png")
def get_tiles(
        request: Request,
        z: Annotated[int, Path(ge=0, le=MAX_ZOOM)], x: float, y: float,
        coeffs: str,
        n: Annotated[int, Query(ge=1, le=MAX_N)],
        iterations: Annotated[int, Query(ge=1, le=MAX_ITERATIONS)],
):
    try:
        coefficients = [float(x) for x in coeffs.split(",")]
    except ValueError:
        raise HTTPException(422, "coeffs must be comma-separated numbers")
    if len(coefficients) > MAX_COEFFICIENTS:
        raise HTTPException(422, f"at most {MAX_COEFFICIENTS} coefficients are allowed")
    real, img = get_zxy_complex_space_offset(z, x, y, n)
    task = Task(0, np.polynomial.Polynomial(coefficients), real, img, iterations=iterations)
    result = get_entrypoints_manager(request).submit_task_to_local_pool_and_wait(task, timeout_secs=5)
    if result is None:
        raise RuntimeError("Task failed, probably timeout")
    _, result = result
    buffer = produce_png_buffer_from_rcm(result)
    return StreamingResponse(buffer, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)


