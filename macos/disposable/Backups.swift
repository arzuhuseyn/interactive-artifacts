import SwiftUI
import UniformTypeIdentifiers

@MainActor
final class Backups: ObservableObject {
    struct Point: Identifiable {
        let id: String
        let date: Date
        let undo: Bool
    }
    @Published var points = [Point]()
    @Published var busy = false
    @Published var warning = false
    @Published var message = ""
    var exported = Data()

    func reset() {
        busy = false
        warning = false
        message = ""
        points = []
        exported = Data()
    }

    func receive(_ event: [String:Any]) {
        if let value = event["warning"] as? Bool { warning = value; return }
        guard busy else { return }
        if let chunk = event["chunk"] as? String {
            guard let data = Data(base64Encoded:chunk), exported.count+data.count <= 12*1024*1024 else {
                busy = false
                message = "Backup exceeded the size limit."
                exported = Data()
                return
            }
            exported.append(data)
            return
        }
        if let error = event["error"] as? String {
            busy = false
            message = error
            exported = Data()
            return
        }
        guard let done = event["done"] as? String else { return }
        busy = false
        points = (event["points"] as? [[String:Any]] ?? []).compactMap {
            guard let id = $0["id"] as? String, let time = $0["time"] as? Double else { return nil }
            return Point(id:id,date:Date(timeIntervalSince1970:time/1000),undo:$0["undo"] as? Bool == true)
        }
        if done == "recover" || done == "import" { message = "Restored saved data and reopened the artifact." }
    }
}

struct BackupsView: View {
    @ObservedObject var playback: Playback
    @ObservedObject var model: Backups
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var repeatPassword = ""
    @State private var importing = false
    @State private var pending = Data()
    @State private var selected = ""
    @State private var confirm = false
    @State private var saving = false
    private var valid: Bool { password.count >= 12 && password.utf16.count <= 1024 }

    private func pick() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [UTType(filenameExtension:"iabackup") ?? .data]
        panel.resolvesAliases = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        let fd = open(url.path,O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
        guard fd >= 0 else { model.message = "Cannot open backup."; return }
        let handle = FileHandle(fileDescriptor:fd,closeOnDealloc:true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(fd,&info) == 0, info.st_mode & S_IFMT == S_IFREG,
              (53...12*1024*1024).contains(info.st_size),
              let data = try? handle.read(upToCount:Int(info.st_size)), data.count == info.st_size,
              data.starts(with:"IABACK01".utf8) else { model.message = "Invalid backup file."; return }
        pending = data
        selected = ""
        confirm = true
    }

    private func save() {
        let data = model.exported
        model.exported = Data()
        guard !data.isEmpty else { return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [UTType(filenameExtension:"iabackup") ?? .data]
        panel.nameFieldStringValue = "IA Backup.iabackup"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            try data.write(to:url,options:.atomic)
            model.message = "Encrypted backup saved."
        } catch { model.message = "Could not save backup. Try a different location." }
    }

    var body: some View {
        VStack(alignment:.leading,spacing:14) {
            Label("Backup and recovery",systemImage:"lock.shield").font(.title2.bold())
            Text("Includes this artifact’s \(playback.online ? "connected" : "offline") localStorage only. IndexedDB, permissions and unsaved edits are excluded.").font(.callout)
            Divider()
            Text("On this Mac").font(.headline)
            if model.warning { Text("Automatic recovery is unavailable. Check available disk space.").foregroundStyle(.orange) }
            if model.points.isEmpty { Text("No recovery points yet.").foregroundStyle(.secondary) }
            ForEach(model.points) { point in
                HStack {
                    Text(point.undo ? "Before restore" : "Autosave")
                    Spacer()
                    Text(point.date,format:.dateTime.month().day().hour().minute().second()).font(.caption)
                    Button("Restore…") { selected = point.id; confirm = true }
                }
            }
            Divider()
            Picker("Backup file",selection:$importing) {
                Text("Create backup").tag(false)
                Text("Restore from file").tag(true)
            }.pickerStyle(.segmented).labelsHidden()
            SecureField("Password · 12 or more characters",text:$password)
            if !importing { SecureField("Repeat password",text:$repeatPassword) }
            if !importing && !repeatPassword.isEmpty && password != repeatPassword {
                Text("The passwords don’t match.").font(.caption).foregroundStyle(.orange)
            }
            Text(importing ? "Only open backups you trust. Use the same artifact and playback mode." :
                 "Keep your password separately. It cannot be recovered. Save a copy outside this Mac.").font(.caption)
            HStack {
                Button(importing ? "Choose backup…" : "Save encrypted backup…") {
                    if importing { pick() }
                    else {
                        saving = true
                        playback.backup("export",password:password)
                        password = ""; repeatPassword = ""
                    }
                }.disabled(!valid || (!importing && password != repeatPassword))
                if model.busy { ProgressView().controlSize(.small) }
                Spacer()
                Button("Done") { dismiss() }
            }
            if !model.message.isEmpty { Text(model.message).font(.callout) }
        }.padding(24).frame(width:480).disabled(model.busy)
        .labelStyle(.titleAndIcon).buttonStyle(.automatic).foregroundStyle(.primary)
        .interactiveDismissDisabled(model.busy)
        .onAppear { playback.backup("list") }
        .onChange(of:model.busy) { _, busy in
            if !busy && saving { saving = false; save() }
        }
        .onChange(of:playback.digest) { _,_ in dismiss() }
        .confirmationDialog("Replace saved data and reopen this artifact?",isPresented:$confirm) {
            Button("Restore and Reopen",role:.destructive) {
                if selected.isEmpty { playback.backup("import",password:password,data:pending) }
                else { playback.backup("recover",point:selected) }
                password = ""; repeatPassword = ""; pending = Data()
            }
            Button("Cancel",role:.cancel) { pending = Data() }
        } message: { Text("Unsaved work will be lost. A local copy of the current data will be kept for undo. The artifact can read restored data with its current website permissions.") }
    }
}
