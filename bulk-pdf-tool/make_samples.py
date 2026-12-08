#!/usr/bin/env python3
"""Generate fake 'scanned' employee documents for testing bulk_pdf.py.

Creates samples/employees.csv and a messy samples/scans/ folder:
single pages, multi-page batches in random order, random file names,
one page with no employee ID and one with an ID that isn't on the list.
All names and data are made up.
"""
import csv
import random
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

random.seed(7)
BASE = Path(__file__).parent / "samples"
SCANS = BASE / "scans"
SCANS.mkdir(parents=True, exist_ok=True)

EMPLOYEES = [
    ("E101", "Arun Kumar"), ("E102", "Priya Raman"), ("E103", "Karthik S"),
    ("E104", "Meena Devi"), ("E105", "Rahul Nair"), ("E106", "Divya M"),
    ("E107", "Suresh Babu"), ("E108", "Lakshmi P"),
]
DOC_TYPES = ["Offer Letter", "Joining Form", "Degree Certificate",
             "Experience Letter", "ID Proof (copy)", "Bank Details Form"]

with open(BASE / "employees.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["emp_id", "name"])
    w.writerows(EMPLOYEES)

pages = []
for emp_id, name in EMPLOYEES:
    for doc in random.sample(DOC_TYPES, random.randint(3, 5)):
        pages.append((emp_id, name, doc))
pages.append((None, "Unknown", "Blank form - no ID written"))
pages.append(("E199", "Ravi T", "Offer Letter"))  # not in employee list
random.shuffle(pages)


def draw(c, emp_id, name, doc):
    w, h = A4
    c.setFont("Helvetica-Bold", 18)
    c.drawString(60, h - 80, "ABC Educational Trust")
    c.setFont("Helvetica", 14)
    c.drawString(60, h - 110, doc)
    c.line(60, h - 120, w - 60, h - 120)
    c.setFont("Helvetica", 12)
    if emp_id:
        c.drawString(60, h - 160, f"Employee ID: {emp_id}")
    c.drawString(60, h - 180, f"Name: {name}")
    y = h - 230
    for _ in range(14):
        c.setFillGray(0.8)
        c.rect(60, y, random.randint(250, 470), 8, fill=1, stroke=0)
        y -= 24
    c.setFillGray(0)
    c.setFont("Helvetica-Oblique", 9)
    c.drawString(60, 40, "SAMPLE DOCUMENT - dummy data for demo")
    c.showPage()


names = ["scan_{:04d}.pdf", "IMG_202611{:02d}_0931.pdf", "New Doc {:02d}.pdf", "docs_batch{}.pdf"]
i, n = 0, 0
while i < len(pages):
    chunk = random.choice([1, 1, 1, 2, 3, 6])
    n += 1
    fname = random.choice(names).format(n)
    c = canvas.Canvas(str(SCANS / fname), pagesize=A4)
    for emp_id, name, doc in pages[i:i + chunk]:
        draw(c, emp_id, name, doc)
    c.save()
    i += chunk

print(f"Created {len(pages)} pages in {len(list(SCANS.glob('*.pdf')))} files under {SCANS}")
