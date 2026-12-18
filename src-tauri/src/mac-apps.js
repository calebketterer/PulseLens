// Run with macOS's built-in JavaScript for Automation. No application-name
// mappings: Launch Services/AppKit is the authority for running applications.
ObjC.import('AppKit');
function string(value) {
    try { return String(ObjC.unwrap(value) || ''); } catch (_) { return ''; }
}
function path(url) {
    try { return string(url.path); } catch (_) { return ''; }
}
function run() {
    var apps = $.NSWorkspace.sharedWorkspace.runningApplications;
    var result = [];
    for (var i = 0; i < Number(apps.count); i++) {
        try {
            var app = apps.objectAtIndex(i);
            var root = path(app.bundleURL);
            var executable = path(app.executableURL);
            if (!root || !executable || root === executable) continue;
            var started = 0;
            try { started = Math.floor(Number(app.launchDate.timeIntervalSince1970)) || 0; } catch (_) {}
            result.push({pid: Number(app.processIdentifier), path: root, executable: executable,
                name: string(app.localizedName), started: started});
        } catch (_) {}
    }
    return JSON.stringify(result);
}
