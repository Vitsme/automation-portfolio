#!/usr/bin/env python3
"""
Bulk PDF Tool - sort, merge, split and rename PDFs in bulk.

Main use case ("sort"):
    A folder of messy scanned PDFs (single pages, multi-page batches, random
    file names) is turned into ONE clean PDF per employee, named
    <EmpID>_<Name>_Documents.pdf, plus a CSV report of what happened.

Each page is matched to an employee by finding an employee ID (e.g. E101)
in the page text. Pages with no ID go to _UNMATCHED.pdf for manual review.

Usage:
    python bulk_pdf.py sort  --input samples/scans --employees samples/employees.csv --output output
    python bulk_pdf.py merge --input a.pdf b.pdf c.pdf --output merged.pdf
    python bulk_pdf.py split --input big.pdf --output pages/
"""
import argparse
import csv
import re
import sys
from collections import defaultdict
from pathlib import Path

from pypdf import PdfReader, PdfWriter


def safe_name(text: str) -> str:
    """Make a string safe for a file name: 'Arun Kumar' -> 'Arun_Kumar'."""
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")


def load_employees(path: Path) -> dict:
    """Read employees.csv (columns: emp_id,name) into {emp_id: name}."""
    with open(path, newline="", encoding="utf-8") as f:
        return {row["emp_id"].strip().upper(): row["name"].strip() for row in csv.DictReader(f)}


def write_pdf(writer: PdfWriter, path: Path) -> None:
    for page in writer.pages:
        page.compress_content_streams()  # lossless compression of page content
    writer.compress_identical_objects()  # de-duplicate repeated objects (fonts, images)
    with open(path, "wb") as f:
        writer.write(f)


def cmd_sort(args) -> int:
    employees = load_employees(Path(args.employees))
    id_pattern = re.compile(args.id_regex, re.IGNORECASE)
    in_dir, out_dir = Path(args.input), Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)

    pages_by_emp = defaultdict(list)  # emp_id -> [(source file, page no, page)]
    unmatched, unknown_ids, report = [], set(), []
    files = sorted(in_dir.glob("*.pdf"))
    if not files:
        print(f"No PDF files found in {in_dir}")
        return 1

    for pdf_path in files:
        reader = PdfReader(pdf_path)
        for i, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            match = id_pattern.search(text)
            emp_id = match.group(0).upper() if match else None
            if emp_id and emp_id in employees:
                pages_by_emp[emp_id].append((pdf_path.name, i, page))
            else:
                if emp_id:
                    unknown_ids.add(emp_id)
                unmatched.append((pdf_path.name, i, page))

    total_pages = sum(len(v) for v in pages_by_emp.values()) + len(unmatched)

    for emp_id in sorted(pages_by_emp):
        writer = PdfWriter()
        for _, _, page in pages_by_emp[emp_id]:
            writer.add_page(page)
        out_name = f"{emp_id}_{safe_name(employees[emp_id])}_Documents.pdf"
        write_pdf(writer, out_dir / out_name)
        sources = sorted({src for src, _, _ in pages_by_emp[emp_id]})
        report.append([emp_id, employees[emp_id], out_name, len(pages_by_emp[emp_id]), "; ".join(sources)])

    if unmatched:
        writer = PdfWriter()
        for _, _, page in unmatched:
            writer.add_page(page)
        write_pdf(writer, out_dir / "_UNMATCHED.pdf")

    missing = sorted(set(employees) - set(pages_by_emp))
    with open(out_dir / "report.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["emp_id", "name", "output_file", "pages", "source_files"])
        w.writerows(report)
        for emp_id in missing:
            w.writerow([emp_id, employees[emp_id], "", 0, "NO DOCUMENTS FOUND"])

    print(f"Scanned {len(files)} files, {total_pages} pages")
    print(f"Created {len(report)} employee PDFs in {out_dir}/")
    print(f"Unmatched pages: {len(unmatched)}" + (" (see _UNMATCHED.pdf)" if unmatched else ""))
    if unknown_ids:
        print(f"IDs not in employee list: {', '.join(sorted(unknown_ids))}")
    if missing:
        print(f"Employees with no documents: {', '.join(missing)}")
    print(f"Report: {out_dir / 'report.csv'}")
    return 0


def cmd_merge(args) -> int:
    writer = PdfWriter()
    for p in args.input:
        for page in PdfReader(p).pages:
            writer.add_page(page)
    write_pdf(writer, Path(args.output))
    print(f"Merged {len(args.input)} files ({len(writer.pages)} pages) -> {args.output}")
    return 0


def cmd_split(args) -> int:
    src = Path(args.input)
    out_dir = Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)
    reader = PdfReader(src)
    for i, page in enumerate(reader.pages, start=1):
        writer = PdfWriter()
        writer.add_page(page)
        write_pdf(writer, out_dir / f"{src.stem}_page{i:03d}.pdf")
    print(f"Split {src.name} into {len(reader.pages)} files in {out_dir}/")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Bulk PDF sort / merge / split tool")
    sub = parser.add_subparsers(dest="command", required=True)

    s = sub.add_parser("sort", help="Sort scanned pages into one PDF per employee")
    s.add_argument("--input", required=True, help="Folder with scanned PDFs")
    s.add_argument("--employees", required=True, help="CSV with emp_id,name columns")
    s.add_argument("--output", required=True, help="Output folder")
    s.add_argument("--id-regex", default=r"\bE\d{3,5}\b", help=r"Regex for employee IDs (default: E followed by 3-5 digits)")
    s.set_defaults(func=cmd_sort)

    m = sub.add_parser("merge", help="Merge several PDFs into one")
    m.add_argument("--input", nargs="+", required=True)
    m.add_argument("--output", required=True)
    m.set_defaults(func=cmd_merge)

    sp = sub.add_parser("split", help="Split a PDF into one file per page")
    sp.add_argument("--input", required=True)
    sp.add_argument("--output", required=True)
    sp.set_defaults(func=cmd_split)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
