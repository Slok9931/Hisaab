"""The installed app's icon, in the colours of the theme.

Browsers read it from the manifest, whose address has to stay the same for an app that is
installed already. So a cookie says which one to send. `npm run themes` makes the files.
"""

from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

COOKIE = "hisaab_icon"  # Set in frontend/src/theme.ts


def router(site: Path) -> APIRouter:
    manifests = {file.stem: file for file in (site / "icons").glob("*.webmanifest")}
    routes = APIRouter()

    @routes.get("/manifest.webmanifest")
    async def manifest(request: Request) -> FileResponse:
        file = manifests.get(request.cookies.get(COOKIE, ""), site / "manifest.webmanifest")
        return FileResponse(
            file,
            media_type="application/manifest+json",
            headers={"Cache-Control": "no-cache", "Vary": "Cookie"},
        )

    return routes
