import JSZip from 'jszip'

export async function makeEpub(options: { version?: 2 | 3; repeats?: number; textSize?: number; unsafePath?: boolean; drm?: boolean } = {}): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip')
  zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>')
  const nav = options.version === 2
    ? '<item id="toc" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
    : '<item id="toc" href="nav/toc.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
  zip.file('OPS/book.opf', `<package><metadata><title>Test Book</title><creator>Test Author</creator><meta name="cover" content="cover"/></metadata><manifest>${nav}<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="cover" href="cover.png" media-type="image/png"/><item id="css" href="book.css" media-type="text/css"/></manifest><spine>${'<itemref idref="a"/>'.repeat(options.repeats ?? 1)}<itemref idref="b"/></spine></package>`)
  zip.file('OPS/a.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1 id="first">First chapter</h1><p id="part">First passage ${'x'.repeat(options.textSize ?? 0)}</p><table><tr><td>Table content</td></tr></table><figure><figcaption>Figure content</figcaption></figure><h1 id="second">Second chapter</h1><p>Second passage</p></body></html>`)
  zip.file('OPS/b.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Second chapter continuation</p></body></html>')
  zip.file('OPS/cover.png', Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]))
  zip.file('OPS/book.css', 'p { color: green; }')
  if (options.version === 2) {
    zip.file('OPS/toc.ncx', '<ncx><navMap><navPoint><navLabel><text>First</text></navLabel><content src="a.xhtml#first"/><navPoint><navLabel><text>Part</text></navLabel><content src="a.xhtml#part"/></navPoint></navPoint><navPoint><navLabel><text>Second</text></navLabel><content src="a.xhtml#second"/></navPoint></navMap></ncx>')
  } else {
    zip.file('OPS/nav/toc.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="../a.xhtml#first">First</a><ol><li><a href="../a.xhtml#part">Part</a></li></ol></li><li><a href="../a.xhtml#second">Second</a></li></ol></nav></body></html>')
  }
  if (options.unsafePath) zip.file('../outside.txt', 'unsafe')
  if (options.drm) zip.file('META-INF/encryption.xml', '<encryption><EncryptedData><EncryptionMethod Algorithm="urn:drm"/></EncryptedData></encryption>')
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
