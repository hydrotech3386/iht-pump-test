import sys
import pymupdf

pdf, png, txt = sys.argv[1:4]
doc = pymupdf.open(pdf)
text = "\n".join(page.get_text() for page in doc)
open(txt, "w").write(text)
page_i = int(sys.argv[4]) if len(sys.argv) > 4 else 0
if page_i < 0:
    page_i += doc.page_count
doc[page_i].get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)).save(png)
print(doc.page_count, page_i)
