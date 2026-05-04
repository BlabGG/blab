import SwiftUI
import BlabCore
import BlabNet

@MainActor
@Observable
final class AddServerFormState {
    var step: Step = .url
    var serverURL = ""
    var serverName = ""
    var serverIconURL: URL?
    var username = ""
    var password = ""
    var mode: AppModel.AuthMode = .login
    var isLoading = false
    var error: String?

    enum Step { case url, auth }
}

struct AddServerView: View {
    let model: AppModel
    let prefilledURL: URL?
    let prefilledServerName: String?
    @State private var form = AddServerFormState()
    @Environment(\.dismiss) private var dismiss

    init(model: AppModel, prefilledURL: URL? = nil, prefilledServerName: String? = nil) {
        self.model = model
        self.prefilledURL = prefilledURL
        self.prefilledServerName = prefilledServerName
    }

    var body: some View {
        Group {
            switch form.step {
            case .url:
                urlStep
            case .auth:
                authStep
            }
        }
        .onAppear {
            if let prefilledURL {
                form.serverURL = prefilledURL.absoluteString
                form.serverName = prefilledServerName ?? prefilledURL.host ?? "Server"
                form.step = .auth
            }
        }
    }

    private var isReAuth: Bool {
        guard let prefilledURL else { return false }
        return model.savedServers.contains { $0.url == prefilledURL }
    }

    private var urlStep: some View {
        Form {
            Section {
                TextField("https://your-server.com", text: $form.serverURL)
                    #if os(iOS)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    #endif
                    .autocorrectionDisabled()
            } header: {
                Text("Server URL")
            } footer: {
                if let error = form.error {
                    Text(error)
                        .foregroundStyle(.red)
                }
            }

            Section {
                Button {
                    Task { await connect() }
                } label: {
                    HStack {
                        Spacer()
                        if form.isLoading {
                            ProgressView()
                        } else {
                            Text("Connect")
                        }
                        Spacer()
                    }
                }
                .disabled(form.serverURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || form.isLoading)
            }
        }
        .navigationTitle("Add Server")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                if !model.savedServers.isEmpty {
                    Button("Cancel") { dismiss() }
                }
            }
        }
    }

    private var authStep: some View {
        Form {
            Section {
                Picker("", selection: $form.mode) {
                    Text("Log In").tag(AppModel.AuthMode.login)
                    Text("Sign Up").tag(AppModel.AuthMode.signup)
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }

            Section {
                TextField("Username", text: $form.username)
                    .textContentType(.username)
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    #endif
                    .autocorrectionDisabled()
                    .onChange(of: form.username) { _, newValue in
                        if newValue.count > 32 {
                            form.username = String(newValue.prefix(32))
                        }
                    }

                SecureField("Password (6+ characters)", text: $form.password)
                    .textContentType(.password)
            } footer: {
                if let error = form.error {
                    Text(error)
                        .foregroundStyle(.red)
                }
            }

            Section {
                Button {
                    Task { await authenticate() }
                } label: {
                    HStack {
                        Spacer()
                        if form.isLoading {
                            ProgressView()
                        } else {
                            Text(form.mode == .login ? "Log In" : "Sign Up")
                        }
                        Spacer()
                    }
                }
                .disabled(form.username.isEmpty || form.password.count < 6 || form.isLoading)
            }
        }
        .navigationTitle(form.serverName)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                if prefilledURL != nil {
                    Button("Cancel") { dismiss() }
                } else {
                    Button("Back") {
                        form.step = .url
                        form.error = nil
                    }
                }
            }
        }
    }

    private func connect() async {
        guard let url = normalizeServerURL(form.serverURL) else {
            form.error = "Invalid URL"
            return
        }

        form.isLoading = true
        form.error = nil

        do {
            let info = try await model.probeServer(url: url)
            form.serverName = info.name
            form.serverIconURL = info.serverIconURL
            form.step = .auth
        } catch {
            form.error = error.localizedDescription
        }

        form.isLoading = false
    }

    private func authenticate() async {
        guard let url = normalizeServerURL(form.serverURL) else {
            form.error = "Invalid URL"
            return
        }

        form.isLoading = true
        form.error = nil

        do {
            if isReAuth {
                try await model.reAuthenticate(
                    url: url,
                    serverName: form.serverName,
                    username: form.username,
                    password: form.password,
                    mode: form.mode
                )
            } else {
                try await model.authenticate(
                    url: url,
                    serverName: form.serverName,
                    username: form.username,
                    password: form.password,
                    mode: form.mode,
                    serverIconURL: form.serverIconURL
                )
            }
        } catch let error as APIError {
            switch error {
            case .httpError(statusCode: 409, _):
                form.error = "Username already taken"
            case .httpError(statusCode: 401, _):
                form.error = "Invalid username or password"
            case .httpError(_, let body):
                form.error = body
            default:
                form.error = error.localizedDescription
            }
        } catch {
            form.error = error.localizedDescription
        }

        form.isLoading = false
    }

    private func normalizeServerURL(_ input: String) -> URL? {
        var urlString = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if !urlString.hasPrefix("http://") && !urlString.hasPrefix("https://") {
            urlString = "https://" + urlString
        }
        while urlString.hasSuffix("/") {
            urlString.removeLast()
        }
        return URL(string: urlString)
    }
}

#Preview {
    AddServerView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
