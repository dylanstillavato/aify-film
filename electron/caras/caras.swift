// caras: detector de caras local (Vision de macOS). No reconoce a nadie: solo dice si hay
// una cara en la imagen, qué parte del fotograma ocupa la mayor y dónde está.
// Uso: caras img1.jpg img2.jpg …  →  una línea JSON por imagen:
//   {"n":2,"area":0.031,"cx":0.48,"cy":0.33,"w":0.15,"h":0.21}
// cx, cy (centro) y w, h de la cara mayor van en fracción de la imagen TAL COMO ESTÁ en el
// archivo (origen arriba a la izquierda), aunque se haya encontrado girándola; sin cara, solo n y area.
// Prueba la imagen derecha y girada 90° a cada lado (brutos grabados de lado).
// Compilar: swiftc -O caras.swift -o caras
import Foundation
import Vision
import ImageIO

struct Cara { var n: Int; var area: Double; var caja: CGRect? }

func detectar(_ url: URL, _ o: CGImagePropertyOrientation) -> Cara {
  let req = VNDetectFaceRectanglesRequest()
  let h = VNImageRequestHandler(url: url, orientation: o, options: [:])
  do { try h.perform([req]) } catch { return Cara(n: 0, area: 0, caja: nil) }
  let caras = (req.results ?? []).filter { $0.confidence > 0.6 }
  guard let mayor = caras.max(by: { $0.boundingBox.width * $0.boundingBox.height < $1.boundingBox.width * $1.boundingBox.height }) else {
    return Cara(n: 0, area: 0, caja: nil)
  }
  let b = mayor.boundingBox
  return Cara(n: caras.count, area: Double(b.width * b.height), caja: aArchivo(b, o))
}

/// La caja de Vision (imagen ya orientada, origen abajo a la izquierda) en coordenadas del
/// archivo con origen arriba a la izquierda.
func aArchivo(_ b: CGRect, _ o: CGImagePropertyOrientation) -> CGRect {
  // Centro en la imagen orientada, origen arriba a la izquierda.
  let X = b.midX
  let Y = 1 - b.midY
  switch o {
  case .right: // el archivo se ve derecho girándolo 90° a la derecha
    return CGRect(x: Y - b.height / 2, y: (1 - X) - b.width / 2, width: b.height, height: b.width)
  case .left: // girándolo 90° a la izquierda
    return CGRect(x: (1 - Y) - b.height / 2, y: X - b.width / 2, width: b.height, height: b.width)
  default:
    return CGRect(x: X - b.width / 2, y: Y - b.height / 2, width: b.width, height: b.height)
  }
}

let f = { (v: CGFloat) in String(format: "%.5f", Double(v)) }
for ruta in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: ruta)
  var mejor = Cara(n: 0, area: 0, caja: nil)
  // Primero la imagen derecha: si ahí hay cara, esa vale (girada, Vision a veces «ve» la misma
  // cara de lado con una caja mal puesta y ganaba por área). Solo si no, se prueba de lado.
  mejor = detectar(url, .up)
  if mejor.n == 0 {
    for o in [CGImagePropertyOrientation.left, .right] {
      let r = detectar(url, o)
      if r.area > mejor.area { mejor = r }
    }
  }
  var linea = "{\"n\":\(mejor.n),\"area\":\(String(format: "%.5f", mejor.area))"
  if let c = mejor.caja {
    linea += ",\"cx\":\(f(c.midX)),\"cy\":\(f(c.midY)),\"w\":\(f(c.width)),\"h\":\(f(c.height))"
  }
  print(linea + "}")
  fflush(stdout)
}
