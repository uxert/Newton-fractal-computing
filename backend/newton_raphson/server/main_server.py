try:
    import fastapi
    import uvicorn
except ImportError:
    raise ImportError("Install requirements/http-server to run FastAPI webserver")

import asyncio
import logging
import math
import os
from concurrent.futures.process import BrokenProcessPool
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
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import Response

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

# hardcoded so that logging sets up correctly even when launching this module directly (gets name __main__ then)
logger = logging.getLogger("newton_raphson.server.main_server")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.epm = EntrypointsManager()
    app.state.epm.spawn_local_workers_pool(int(os.getenv("WORKERS", "4")))

    yield
    app.state.epm.kill_all_workers()

app = FastAPI(lifespan=lifespan)
# The frontend is served from a different origin and needs CORS to read the health check
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"])

# A dead worker process breaks the pool permanently. Fail fast and let the container runtime restart us;
# os._exit because a raised exception would just be turned into a 500 by uvicorn and the server would keep running
@app.exception_handler(BrokenProcessPool)
async def _exit_on_broken_pool(request: Request, exc: BrokenProcessPool):
    logger.critical(f"Process pool is broken, exiting so the container gets restarted: {exc}")
    os._exit(1)

#  bare app.state doesn't support typing
def get_entrypoints_manager(request: Request) -> EntrypointsManager:
    return cast(EntrypointsManager, request.app.state.epm)

@app.get("/")
def read_root():
    return {"Hello": "World"}

@app.get("/api/health")
async def health():
    return {"status": "ok"}

async def _wait_for_disconnect(request: Request) -> None:
    while (await request.receive())["type"] != "http.disconnect":
        pass


def validate_tile_request(coeffs: str) -> list[float]:
    try:
        coefficients = [float(x) for x in coeffs.split(",")]
    except ValueError:
        raise HTTPException(422, "coeffs must be comma-separated numbers")
    if not all(math.isfinite(c) for c in coefficients):
        raise HTTPException(422, "coeffs must be finite numbers")
    if len(coefficients) > MAX_COEFFICIENTS:
        raise HTTPException(422, f"at most {MAX_COEFFICIENTS} coefficients are allowed")
    return coefficients


@app.get("/api/tiles/{z}/{x}/{y}.png")
async def get_tiles(
        request: Request,
        z: Annotated[int, Path(ge=0, le=MAX_ZOOM)], x: float, y: float,
        coeffs: str,
        n: Annotated[int, Query(ge=1, le=MAX_N)],
        iterations: Annotated[int, Query(ge=1, le=MAX_ITERATIONS)],
):
    coefficients = validate_tile_request(coeffs)
    real, img = get_zxy_complex_space_offset(z, x, y, n)
    task = Task(0, np.polynomial.Polynomial(coefficients), real, img, iterations=iterations)
    future = get_entrypoints_manager(request).submit_task_to_local_pool_nowait(task)
    if future is None:
        raise HTTPException(503, "Local workers are not running")
    asyncio_future = asyncio.wrap_future(future)
    disconnect = asyncio.create_task(_wait_for_disconnect(request))
    try:
        done, _ = await asyncio.wait({asyncio_future, disconnect}, timeout=5, return_when=asyncio.FIRST_COMPLETED)
    finally:
        disconnect.cancel()
    if asyncio_future not in done:
        # Removes the task only if it hasn't started yet; a running task finishes and its result is dropped
        removed_from_queue = future.cancel()
        cancel_reason = "client disconnected" if disconnect in done else "timeout"
        logger.info(f"Tile {z}/{x}/{y} cancelled ({cancel_reason}), removed from queue: {removed_from_queue}")
        if disconnect in done:
            return Response(status_code=499)  # client closed the request, nobody will read this
        raise HTTPException(504, "Tile computation timed out")
    worker_result = asyncio_future.result()
    if worker_result is None:
        # the worker catches its own exceptions, logs them and returns None
        logger.error(f"Tile {z}/{x}/{y} failed in worker")
        raise HTTPException(500, "Tile computation failed")
    logger.info(f"Tile {z}/{x}/{y} finished")
    _, result = worker_result
    buffer = await run_in_threadpool(produce_png_buffer_from_rcm, result)
    return Response(buffer.getvalue(), media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)


