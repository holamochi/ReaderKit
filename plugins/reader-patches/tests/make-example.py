"""Create small synthetic review copies (and one ordinary paper) without any dependencies.

python3 make-example.py OUTPUT.pdf [inline|every5|samefont|stack|table|refs|rows|bib]
"""
from pathlib import Path
import sys

BODY = """We walked along the harbour before the first ferry left and wrote down every
sound we could hear. The gulls were louder than the engines, and the ropes made
a slow knocking noise against the wooden posts. By seven the market had opened
and the smell of bread reached the end of the pier. Nobody seemed to be in a
hurry. A child counted 12 boats, then lost track and started again from 1. The
notes from that morning fill three pages, and most of them are about the light.
Later we compared them with the notes from 2019 and found the same words used
in a different order. The harbour had changed less than we had expected, and
the timetable on the wall still listed 5 crossings a day. We bought tickets for
the last one and sat outside, where the wind made it impossible to keep reading.
On the island the path climbs past a row of low white houses. Each garden has a
gate, and each gate has a bell that no one rings. We reached the lighthouse at
noon and waited for the keeper, who told us that the lamp turns once every 20
seconds and has done so since the tower was built.""".splitlines()


def text(font, size, x, y, s):
    s = s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    return f"BT /{font} {size} Tf 1 0 0 1 {x} {y} Tm ({s}) Tj ET"


def page(number, mode):
    out, line = [], (number - 1) * 32
    y = 700
    if mode == "refs":
        # Hanging numbers of a reference list, two printed lines per entry.
        for i in range(24):
            out.append(text("R", 10.5, 84, y, str((number - 1) * 24 + i + 1)))
            for row in (BODY[i % 14], BODY[(i + 5) % 14][:48]):
                out.append(text("R", 10.5, 108, y, row))
                y -= 13
        return "\n".join(out).encode()
    if mode in ("rows", "bib"):
        # Numbers in the right margin. Zotero takes both the rows of the real
        # table (rows) and the references with a hanging indent (bib) for tables.
        y, n = 740, (number - 1) * 100

        def row(cells, step=12.5):
            nonlocal y, n
            y, n = y - step, n + 1
            out.extend(text("R", 10, x, y, cell) for x, cell in cells)
            out.append(text("H", 8, 566, y, f"{n:03d}"))

        for line_text in BODY:
            row([(72, line_text)])
        y -= 14
        if mode == "rows":
            row([(100, "Vessel"), (200, "Departure"), (300, "Status"), (400, "Seats")])
            for i in range(1, 11):
                row([(100, f"Ferry {i}"), (200, f"{7 + i}:30"), (300, "on time"), (400, str(90 + 7 * i))])
        else:
            for i in range(6):
                row([(72, BODY[i][:74])], 16)
                row([(83, BODY[i + 5][:70])])
                row([(83, BODY[i + 3][:30] + ".")])
        y -= 14
        for line_text in BODY[3:9]:
            row([(72, line_text)])
        out.append(text("R", 10, 303, 30, str(number)))
        return "\n".join(out).encode()
    out.append(text("B", 14, 108, y, f"{number} Notes from the harbour"))
    rows = [y]
    for part in range(2):
        y -= 26
        for row in BODY:
            out.append(text("R", 10.5, 108, y, row))
            rows.append(y)
            y -= 14
    if mode == "table":
        # An index column that sticks out to the left of the body text.
        out.append(text("R", 10, 108, y - 10, "Table 1: Crossings recorded during the week."))
        for i in range(1, 9):
            for x, cell in ((84, str(i)), (150, f"Ferry {i}"), (260, f"{7 + i}:30"), (360, "on time")):
                out.append(text("R", 9, x, y - 14 - 13 * i, cell))
    else:
        for i, row_y in enumerate(rows, 1):
            n = line + i
            if mode == "every5" and n % 5:
                continue
            font, size = ("R", 10.5) if mode == "samefont" else ("H", 6)
            number_text = text(font, size, 84, row_y, str(n))
            if mode == "stack":
                out.append(number_text)
            else:
                # lineno prints each number together with its line.
                at = next(k for k, op in enumerate(out) if f" 108 {row_y} Tm" in op)
                out.insert(at, number_text)
    out.append(text("R", 10, 303, 40, str(number)))
    return "\n".join(out).encode()


def example(mode="inline", pages=3):
    fonts = {"R": "Times-Roman", "B": "Times-Bold", "H": "Helvetica"}
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b""]
    refs = []
    for name, base in fonts.items():
        objects.append(f"<< /Type /Font /Subtype /Type1 /BaseFont /{base} >>".encode())
        refs.append(f"/{name} {len(objects)} 0 R")
    kids = []
    for i in range(1, pages + 1):
        content = page(i, mode)
        n = len(objects) + 1
        kids.append(f"{n} 0 R")
        objects.append((
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {n + 1} 0 R "
            f"/Resources << /Font << {' '.join(refs)} >> >> >>"
        ).encode())
        objects.append(b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream")
    objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {pages} >>".encode()
    buf, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, body in enumerate(objects, 1):
        offsets.append(len(buf))
        buf.extend(b"%d 0 obj\n" % i + body + b"\nendobj\n")
    xref = len(buf)
    buf.extend(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for offset in offsets:
        buf.extend(b"%010d 00000 n \n" % offset)
    buf.extend(b"trailer\n<< /Root 1 0 R /Size %d >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref))
    return bytes(buf)


if __name__ == "__main__":
    Path(sys.argv[1]).write_bytes(example(*sys.argv[2:3]))
