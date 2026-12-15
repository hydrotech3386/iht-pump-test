import sys
import pymupdf

pdf, png, txt = sys.argv[1:]
doc = pymupdf.open(pdf)
text = "\n".join(page.get_text() for page in doc)
open(txt, "w").write(text)
doc[0].get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)).save(png)
print(doc.page_count)
