// Ask AppKit for the actual running application icon (supports asset catalogs,
// custom Finder icons and nonstandard bundles), then the file's native icon.
// Output only a TIFF at the private path created by the Rust caller.
ObjC.import('AppKit');
function exists(value) { try { return !!value && !value.isNil(); } catch (_) { return false; } }
function string(value) { try { return String(ObjC.unwrap(value) || ''); } catch (_) { return ''; } }
function run(argv) {
    var pid = Number(argv[0]), executable = argv[1], bundle = argv[2], output = argv[3], started = Number(argv[4] || 0);
    var image = null;
    try {
        var app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
        // Don't use an app's icon after PID reuse.
        var matchingExecutable = exists(app) && exists(app.executableURL) &&
            string(app.executableURL.URLByResolvingSymlinksInPath.path) ===
            string($.NSURL.fileURLWithPath(executable).URLByResolvingSymlinksInPath.path);
        var launched = 0;
        try { launched = Math.floor(Number(app.launchDate.timeIntervalSince1970)) || 0; } catch (_) {}
        var matchingLaunch = started > 0 && launched > 0 && Math.abs(started-launched) <= 1;
        if (exists(app) && (matchingExecutable || matchingLaunch) &&
            !(started > 0 && launched > 0 && Math.abs(started-launched) > 3)) {
            if (exists(app.icon)) image = app.icon;
            var registered = exists(app.bundleURL) ? string(app.bundleURL.path) : '';
            if (registered) bundle = registered;
        }
    } catch (_) {}
    var workspace = $.NSWorkspace.sharedWorkspace;
    if (!exists(image) && bundle) {
        // Respect the bundle's declared icon even if the bundle has an unusual
        // extension, then let Launch Services resolve asset-catalog icons.
        try {
            var info = $.NSBundle.bundleWithPath(bundle);
            if (exists(info)) {
                var iconFile = string(info.objectForInfoDictionaryKey('CFBundleIconFile'));
                if (iconFile) {
                    var dot = iconFile.lastIndexOf('.');
                    var resource = info.pathForResourceOfType(dot>0?iconFile.slice(0,dot):iconFile,dot>0?iconFile.slice(dot+1):'icns');
                    if (exists(resource)) image = $.NSImage.alloc.initWithContentsOfFile(resource);
                }
            }
        } catch (_) {}
        if (!exists(image)) image = workspace.iconForFile(bundle);
    }
    if (!exists(image) && executable) image = workspace.iconForFile(executable);
    if (!exists(image)) throw Error('No native icon');
    var tiff = image.TIFFRepresentation;
    if (!exists(tiff) || !tiff.writeToFileAtomically(output,true)) throw Error('Icon export failed');
    return '';
}
