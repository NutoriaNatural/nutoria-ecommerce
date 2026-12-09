"""Read and render generated fictional PDFs; never connects to the store or Neon."""
import sys
from pathlib import Path
import pymupdf
from zipfile import ZipFile
import xml.etree.ElementTree as ET

directory = Path(sys.argv[1])
ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
with ZipFile(directory / "Nutoria-pedidos-ejemplo.xlsx") as book:
    strings = ["".join(cell.itertext()) for cell in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    for name in ["xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]:
        sheet = ET.fromstring(book.read(name))
        assert not sheet.findall(".//s:f", ns)
    sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
    cells = {c.attrib["r"]: c for c in sheet.findall(".//s:c", ns)}
    for address, expected in [("E6", "00012345"), ("Q6", "00000001234")]:
        cell = cells[address]
        assert cell.attrib["t"] == "s"
        assert strings[int(cell.find("s:v", ns).text)] == expected
    assert float(cells["K6"].find("s:v", ns).text) == 20000
    assert float(cells["M6"].find("s:v", ns).text) == 36000
    print({"xlsx": "verified", "identifiers": "literal text, leading zeros preserved", "formulas": 0})
for name in ["Nutoria-remision-ejemplo.pdf", "Nutoria-remision-multipagina.pdf"]:
    document = pymupdf.open(directory / name)
    texts = []
    for index, page in enumerate(document):
        assert abs(page.rect.width - 612) < 0.1 and abs(page.rect.height - 792) < 0.1
        contents = page.get_text()
        texts.append(contents)
        assert "REMISIÓN" in contents
        assert "No sustituye una factura" in contents
        assert "NOTA_INTERNA_SECRETA" not in contents and "BANCO_SECRETO" not in contents
        if index > 0 and "Producto ficticio" in contents:
            assert "Presentación" in contents and "Valor unitario" in contents
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                for span in line["spans"]:
                    x0, y0, x1, y1 = span["bbox"]
                    assert x0 >= 32 and x1 <= 580 and y0 >= 30 and y1 <= 760, (name, index, span)
        page.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)).save(directory / f"{name[:-4]}-{index+1}.png")
    assert "Almendras de ejemplo" in "".join(texts) if name.endswith("ejemplo.pdf") else "Producto ficticio 65" in "".join(texts)
    assert len(document) == 1 if name.endswith("ejemplo.pdf") else len(document) > 1
    print({"file": name, "pages": len(document), "letter": True, "selectable_text": True, "all_pages_rendered": True})
