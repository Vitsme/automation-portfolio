# Bulk PDF Tool – Sort, Merge, Split & Rename

Turns a folder of messy scanned PDFs into **one clean, compressed PDF per employee**, named by rule, with a CSV report.

![Bulk PDF tool](../images/bulk-pdf-tool.png)

> Demo project with made-up sample data.

## The problem
HR teams receive hundreds of scans: single pages, 48-page batches, random file names like `IMG_20261104_0931.pdf` or `New Doc 02.pdf`. Sorting them into employee files by hand takes days.

## What it does
1. Reads every page of every PDF in a folder
2. Finds the employee ID on each page (e.g. `E101`)
3. Groups pages by employee and merges them into `E101_Arun_Kumar_Documents.pdf`
4. Compresses each output file
5. Puts pages with no ID (or an unknown ID) into `_UNMATCHED.pdf` for manual review
6. Writes `report.csv`: pages per employee, source files, and employees with **no documents found**

## Try it
```bash
pip install -r requirements.txt
python make_samples.py          # creates 32 fake pages in 13 messy files
python bulk_pdf.py sort --input samples/scans --employees samples/employees.csv --output output
```

Sample run:
```
Scanned 13 files, 32 pages
Created 8 employee PDFs in output/
Unmatched pages: 2 (see _UNMATCHED.pdf)
IDs not in employee list: E199
Report: output/report.csv
```

## Other commands
```bash
python bulk_pdf.py merge --input a.pdf b.pdf c.pdf --output merged.pdf
python bulk_pdf.py split --input big.pdf --output pages/
```

## Customise
- Different ID format? Use `--id-regex`, e.g. `--id-regex "SSM\d{4}"`
- Real paper scans (images, no text)? Run OCR first (e.g. `ocrmypdf`) so page text can be read.

**Tech:** Python, pypdf, reportlab
