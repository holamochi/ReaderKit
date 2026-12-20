"""Create a small synthetic PDF with a space represented by a leading TJ adjustment."""
from pathlib import Path
import sys


def example(pages=1):
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>",
    ]
    kids = []
    for i in range(pages):
        n = len(objects) + 1
        kids.append(f"{n} 0 R")
        objects.append((
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {n+1} 0 R "
            "/Resources << /Font << /R 3 0 R /I 4 0 R /B 5 0 R >> >> >>"
        ).encode())
        content = f"""BT
/B 16 Tf 76 704 Td (Field notes from the night train) Tj
/R 12 Tf 0 -51 Td (We followed the) Tj /I 12 Tf [-250(river)] TJ /R 12 Tf [-250(until the lights of the town came into view.)] TJ
/R 12 Tf 0 -16 Td (At the next station we stopped for) Tj /I 12 Tf [-250(tea)] TJ /R 12 Tf [-250(and)] TJ /I 12 Tf [-250(bread)] TJ /R 12 Tf (.) Tj
/B 12 Tf 0 -35 Td (By sunrise.) Tj /R 12 Tf [-420(The hills were covered in mist. Our train crossed the)] TJ
/I 12 Tf 0 -16 Td (old bridge) Tj /R 12 Tf [-250(just as the last stars faded from the sky.)] TJ
/R 10 Tf 218 -500 Td ({i+1}) Tj
ET
""".encode()
        objects.append(b"<< /Length %d >>\nstream\n" % len(content) + content + b"endstream")
    objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {pages} >>".encode()
    buf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objects, 1):
        offsets.append(len(buf))
        buf.extend(b"%d 0 obj\n" % i + body + b"\nendobj\n")
    xref = len(buf)
    buf.extend(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects)+1))
    for offset in offsets:
        buf.extend(b"%010d 00000 n \n" % offset)
    buf.extend(b"trailer\n<< /Root 1 0 R /Size %d >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects)+1, xref))
    return bytes(buf)


if __name__ == "__main__":
    Path(sys.argv[1]).write_bytes(example(int(sys.argv[2]) if len(sys.argv) > 2 else 1))
