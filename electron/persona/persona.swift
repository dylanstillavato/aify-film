// persona: silueta de las personas de un vídeo (Vision de macOS), fotograma a fotograma.
// No reconoce a nadie: solo separa a la persona del fondo, para poner texto detrás.
// Uso: persona <video.mp4> <salida.raw> <giro 0|90|180|270> <fps> <lado mayor>
// Escribe en salida.raw fotogramas en gris de 8 bits (en la orientación del archivo) y
// imprime {"w":..,"h":..,"fps":..,"n":..}.
import AVFoundation
import CoreImage
import Foundation
import Vision

let a = CommandLine.arguments
guard a.count >= 6 else { FileHandle.standardError.write("uso: persona video salida giro fps lado\n".data(using: .utf8)!); exit(2) }
let entrada = URL(fileURLWithPath: a[1])
let salida = a[2]
let giro = Int(a[3]) ?? 0
let fps = Double(a[4]) ?? 15
let lado = Double(a[5]) ?? 256

let asset = AVURLAsset(url: entrada)
guard let pista = asset.tracks(withMediaType: .video).first else { exit(3) }
let tam = pista.naturalSize
let k = lado / Double(max(tam.width, tam.height))
let W = Int((Double(tam.width) * k / 2).rounded()) * 2
let H = Int((Double(tam.height) * k / 2).rounded()) * 2

let lector = try! AVAssetReader(asset: asset)
let out = AVAssetReaderTrackOutput(track: pista, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
out.alwaysCopiesSampleData = false
lector.add(out)
lector.startReading()

FileManager.default.createFile(atPath: salida, contents: nil)
let fh = FileHandle(forWritingAtPath: salida)!
let ctx = CIContext(options: [.workingColorSpace: NSNull()])
let gris = CGColorSpaceCreateDeviceGray()
let ida: CGImagePropertyOrientation = giro == 90 ? .right : giro == 180 ? .down : giro == 270 ? .left : .up
let vuelta: CGImagePropertyOrientation = giro == 90 ? .left : giro == 180 ? .down : giro == 270 ? .right : .up

let req = VNGeneratePersonSegmentationRequest()
req.qualityLevel = .balanced
req.outputPixelFormat = kCVPixelFormatType_OneComponent8

var n = 0
var ultimo = Data(count: W * H)
while let s = out.copyNextSampleBuffer() {
  guard let pb = CMSampleBufferGetImageBuffer(s) else { continue }
  let t = CMSampleBufferGetPresentationTimeStamp(s).seconds
  if t + 0.5 / fps < Double(n) / fps { continue }
  autoreleasepool {
    let img = CIImage(cvPixelBuffer: pb).oriented(ida)
    let h = VNImageRequestHandler(ciImage: img, options: [:])
    var datos = Data(count: W * H)
    if (try? h.perform([req])) != nil, let m = req.results?.first?.pixelBuffer {
      var mi = CIImage(cvPixelBuffer: m).oriented(vuelta)
      mi = mi.transformed(by: CGAffineTransform(translationX: -mi.extent.origin.x, y: -mi.extent.origin.y))
      mi = mi.transformed(by: CGAffineTransform(scaleX: CGFloat(W) / mi.extent.width, y: CGFloat(H) / mi.extent.height))
      // Sin voltear: render(toBitmap:) ya escribe la fila de arriba primero (comprobado contra el fotograma).
      datos.withUnsafeMutableBytes { p in
        ctx.render(mi, toBitmap: p.baseAddress!, rowBytes: W, bounds: CGRect(x: 0, y: 0, width: W, height: H), format: .L8, colorSpace: gris)
      }
    }
    // Rellena los huecos si el vídeo va a menos fps que la máscara.
    while t + 0.5 / fps >= Double(n + 1) / fps && n > 0 { fh.write(ultimo); n += 1 }
    fh.write(datos)
    ultimo = datos
    n += 1
  }
}
fh.closeFile()
print("{\"w\":\(W),\"h\":\(H),\"fps\":\(fps),\"n\":\(n)}")
