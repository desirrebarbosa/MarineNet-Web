import uvicorn

import settings


def main():
    uvicorn.run("app:app", host=settings.host(), port=settings.port(), workers=1)


if __name__ == "__main__":
    main()
