// caras: detector de caras local (Vision de macOS). No reconoce a nadie: solo dice si hay
// una cara en la imagen y qué parte del fotograma ocupa la mayor.
// Uso: caras img1.jpg img2.jpg …  →  una línea JSON por imagen: {"n":2,"area":0.031}
// Prueba la imagen derecha y girada 90° a cada lado (brutos grabados de lado).
import Foundation
import Vision
import ImageIO

func detectar(_ url: URL, _ o: CGImagePropertyOrientation) -> (Int, Double) {
  let req = VNDetectFaceRectanglesRequest()
  let h = VNImageRequestHandler(url: url, orientation: o, options: [:])
  do { try h.perform([req]) } catch { return (0, 0) }
  let caras = (req.results ?? []).filter { $0.confidence > 0.6 }
  let mayor = caras.map { Double($0.boundingBox.width * $0.boundingBox.height) }.max() ?? 0
  return (caras.count, mayor)
}

for ruta in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: ruta)
  var mejor = (0, 0.0)
  for o in [CGImagePropertyOrientation.up, .left, .right] {
    let r = detectar(url, o)
    if r.1 > mejor.1 { mejor = r }
  }
  print("{\"n\":\(mejor.0),\"area\":\(String(format: "%.5f", mejor.1))}")
  fflush(stdout)
}
