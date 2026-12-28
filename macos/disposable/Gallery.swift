import SwiftUI

struct GalleryItem: Identifiable {
    let id: String
    let snapshot: SceneSnapshot?
    let error: ImportFailure?
    let cover: CGImage?

    init(_ url: URL) {
        id = url.lastPathComponent
        do {
            let verified = try SceneReader.verify(SceneSnapshot.read(url))
            snapshot = verified
            cover = ArtifactCover.galleryImage(verified.scene)
            error = nil
        } catch {
            snapshot = nil
            cover = nil
            self.error = error as? ImportFailure ?? .invalid
        }
    }
}

@MainActor
final class Gallery: ObservableObject {
    @Published var items: [GalleryItem] = []
    @Published private(set) var count = 0
    @Published var title = ""
    @Published var status = ""
    @Published var page = 0
    @Published var more = false
    @Published private(set) var folder: URL?
    private var task: Task<Void, Never>?
    private static let limit = 12

    func choose() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.prompt = "Browse Artifacts"
        panel.begin { response in
            if response == .OK, let url = panel.url { self.load(url) }
        }
    }

    func refresh(_ index: Int = 0) {
        if let folder { load(folder, index) }
    }

    func close() {
        cancel()
        folder = nil
        items = []
        count = 0
        status = ""
        page = 0
        more = false
        title = ""
    }

    func cancel() { task?.cancel() }

    func load(_ url: URL, _ index: Int = 0) {
        cancel()
        folder = url
        title = url.lastPathComponent
        items = []
        count = 0
        page = index
        more = false
        status = "Checking files…"
        let size = Self.limit
        task = Task {
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            let files = await Task.detached {
                try? FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: nil,
                    options: .skipsHiddenFiles).filter { $0.pathExtension.lowercased() == "ia" }
                    .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
            }.value
            guard !Task.isCancelled else { return }
            guard let files else { status = "Can’t read this folder. Choose it again."; return }
            count = files.count
            let batch = files.dropFirst(index * size).prefix(size)
            more = files.count > (index + 1) * size
            var previews = [GalleryItem]()
            for file in batch {
                let item = await Task.detached { GalleryItem(file) }.value
                guard !Task.isCancelled else { return }
                previews.append(item)
                if previews.count == 1 { items = previews }
            }
            if previews.count > 1 { items = previews }
            status = batch.isEmpty ? "No .ia files here. Choose another folder or refresh." : ""
            FileHandle.standardError.write(Data("IA Player: gallery ready (\(items.count))\n".utf8))
        }
    }
}

struct Thumbnail: View {
    let item: GalleryItem
    @State private var hovered = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        VStack(spacing: 0) {
            Color(white: 0.095).aspectRatio(1.6, contentMode: .fit)
                .overlay {
                    if let cover = item.cover {
                        Image(decorative: cover, scale: 2).resizable().interpolation(.high)
                    } else {
                        Label(item.error?.rawValue ?? "Preview unavailable", systemImage: "exclamationmark.triangle")
                            .font(.callout).padding()
                    }
                }
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: item.snapshot?.scene.document.title ?? item.id)
                        .font(.system(size: 15, weight: .semibold))
                    Text(verbatim: item.id).font(.system(size: 12)).foregroundStyle(.secondary)
                        .truncationMode(.middle)
                }.lineLimit(1).layoutPriority(1)
                Spacer(minLength: 0)
                if let value = item.snapshot?.scene.document.scene.output {
                    Text(verbatim: value).foregroundStyle(Palette.mint)
                        .font(.system(size: 12, weight: .medium)).lineLimit(1)
                }
            }.padding(14)
        }
        .background(Color(white: hovered ? 0.19 : 0.135))
        .clipShape(shape).contentShape(shape)
        .overlay(shape.strokeBorder(hovered ? Palette.mint : Color.white.opacity(0.10)))
        .onHover { hovered = $0 && item.snapshot != nil }
    }
}

struct GalleryView: View {
    @ObservedObject var gallery: Gallery
    let review: (SceneSnapshot) -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text(gallery.count == 1 ? "1 artifact" : "\(gallery.count) artifacts")
                    .font(.headline)
                Spacer()
                if gallery.page > 0 || gallery.more {
                    Text("Page \(gallery.page + 1)").foregroundStyle(.secondary)
                    if gallery.page > 0 { Button("Previous") { gallery.refresh(gallery.page - 1) } }
                    if gallery.more { Button("Next") { gallery.refresh(gallery.page + 1) } }
                }
            }.buttonStyle(PlayerButton(compact: true))
            if !gallery.status.isEmpty { Text(gallery.status).foregroundStyle(.secondary) }
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 202, maximum: 320), spacing: 16)], spacing: 18) {
                    ForEach(gallery.items) { item in
                        Button {
                            if let snapshot = item.snapshot { review(snapshot) }
                        } label: { Thumbnail(item: item) }
                        .buttonStyle(.plain).disabled(item.snapshot == nil)
                        .accessibilityLabel(Text(verbatim: item.id))
                        .accessibilityHint(Text(item.error?.rawValue ?? "Review artifact"))
                        .help(item.error?.rawValue ?? "Review \(item.id)")
                    }
                }
            }.id(gallery.page)
        }.padding(.horizontal, 24).padding(.top, 18).padding(.bottom, 12)
    }
}
