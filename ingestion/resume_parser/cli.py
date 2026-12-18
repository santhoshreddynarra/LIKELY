from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from ingestion.resume_parser.extractor import parse_resume_bytes


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Extract text and structured JSON from PDF/DOCX resumes"
    )
    parser.add_argument("--file", required=True, help="Path to resume file")
    parser.add_argument("--name", help="Original filename for extension detection")
    parser.add_argument("--mime", help="Original MIME type", default=None)
    args = parser.parse_args()

    file_path = Path(args.file)
    if not file_path.is_file():
        print(
            json.dumps(
                {
                    "status": "MALFORMED",
                    "extractedText": "",
                    "structuredData": None,
                    "errorMessage": f"File not found: {args.file}",
                }
            )
        )
        return 1

    raw_bytes = file_path.read_bytes()
    result = parse_resume_bytes(
        raw_bytes,
        file_name=args.name or file_path.name,
        mime_type=args.mime,
    )
    sys.stdout.write(result.model_dump_json() + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
