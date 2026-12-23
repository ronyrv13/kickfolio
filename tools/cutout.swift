// Cuts the main subject out of photos with the Mac's own Vision framework. Nothing leaves the computer.
// swiftc -O tools/cutout.swift -o data/tools/cutout     then:  cutout in.webp out.png [in out ...]
import CoreImage
import Foundation
import Vision
let ctx = CIContext(), a = Array(CommandLine.arguments.dropFirst())
var failed = 0
for i in stride(from: 0, to: a.count - 1, by: 2) {
  autoreleasepool {
    do {
      let h = VNImageRequestHandler(url: URL(fileURLWithPath: a[i])), r = VNGenerateForegroundInstanceMaskRequest()
      try h.perform([r])
      guard let o = r.results?.first else { failed += 1; return }
      let px = try o.generateMaskedImage(ofInstances: o.allInstances, from: h, croppedToInstancesExtent: false)
      try ctx.writePNGRepresentation(of: CIImage(cvPixelBuffer: px), to: URL(fileURLWithPath: a[i + 1]), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
    } catch { failed += 1; FileHandle.standardError.write("\(a[i]): \(error)\n".data(using: .utf8)!) }
  }
}
exit(failed > 0 ? 1 : 0)
