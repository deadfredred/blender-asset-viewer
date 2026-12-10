# Deadfred Blender Checker

Deadfred Blender Checker is a desktop utility for quickly inspecting Blender
assets before using them in a project. Open or drag and drop `.blend`, `.glb`,
or `.gltf` files to preview the model, inspect scene statistics, and check
Godot 4 compatibility.

## Features

- Preview Blender and glTF assets in an interactive 3D viewport.
- Drag and drop files or use the **Open File** dialog.
- Read Blender version, scene, object, mesh, vertex, face, edge, material,
  image, camera, light, action, and collection information.
- Preview animations when they are present.
- Convert `.blend` files to GLB for previewing.
- Run Godot 4 compatibility checks.
- Connect a Godot project and inspect project-related asset information.
- Light and dark themes.

## Requirements

- **Blender** must be installed for `.blend` conversion and metadata extraction.
  The application searches for Blender on `PATH` and in common installation
  locations.
- Windows 10 or later, or a modern Linux distribution.
- A graphics driver supporting WebGL 2 / hardware-accelerated Electron
  rendering.

Download Blender from [blender.org/download](https://www.blender.org/download/).
If Blender is installed in a non-standard location, use the application's
**Locate Blender** option when available, or add Blender to your system
`PATH`.

## Releases

Stable Windows portable builds are attached directly to each GitHub release.
Download the asset named like
`Deadfred-Blender-Checker-v0.1-portable.exe` and run it without an installer.
Windows installer builds are also included for users who want automatic
updates. New `v*` tags automatically build and publish fresh Windows
installer and portable executables.

## Installation

### Windows

Download the Windows installer or portable executable from the project's
GitHub Releases page:

1. Run `Deadfred Blender Checker-<version>-portable.exe` for the portable
   version, or run the Windows installer.
2. Follow the installer prompts if using the installer.
3. Start **Deadfred Blender Checker**.

If you are building from source, see [Building from source](#building-from-source).

### Linux

The Linux build provides an AppImage and a Debian package.

#### AppImage (Ubuntu, Debian, Fedora, Arch, openSUSE, and most other distros)

1. Download the `.AppImage` from GitHub Releases.
2. Make it executable:

   ```bash
   chmod +x Deadfred-Blender-Checker-*.AppImage
   ```

3. Run it:

   ```bash
   ./Deadfred-Blender-Checker-*.AppImage
   ```

If your desktop environment offers **Allow Launching** or **Make Executable**,
you can enable that option instead of using `chmod`.

#### Debian and Ubuntu (`.deb`)

Download the `.deb` package and install it with:

```bash
sudo apt install ./deadfred-blender-checker-*.deb
```

This also installs any package dependencies. Start the application from the
desktop menu or by running:

```bash
deadfred-blender-checker
```

#### Fedora

The AppImage is the recommended option. After making it executable as shown
above, it runs without a distribution-specific installation step.

#### Arch Linux

The AppImage is the recommended option. Make it executable and launch it
directly. A desktop launcher can be created with your desktop environment's
application-menu editor if desired.

#### openSUSE

The AppImage is the recommended option. Make it executable and launch it
directly.

## Using the application

1. Install Blender and ensure it can be found by the application.
2. Start Deadfred Blender Checker.
3. Drag a `.blend`, `.glb`, or `.gltf` file into the window, or click
   **Open File**.
4. Inspect the 3D preview and the information panel.
5. Use **Connect Godot Project** when you want to compare an asset with a
   Godot 4 project.

The application does not modify the original asset. Blender is run in
background mode to extract metadata and, for `.blend` files, create a temporary
GLB preview.

## Building from source

### Common setup

Install Node.js and npm, then clone the repository:

```bash
git clone https://github.com/deadfredred/blender-asset-viewer.git
cd blender-asset-viewer
npm install
```

Run the application during development:

```bash
npm start
```

### Linux build

The helper script builds an AppImage:

```bash
chmod +x build-linux.sh
./build-linux.sh
```

To build all Linux targets configured for Electron Builder (AppImage and
Debian package):

```bash
npx electron-builder --linux
```

Output is written to `dist/`.

### Windows build

From a Windows command prompt or PowerShell:

```powershell
npm install
npm run dist
```

This creates the portable executable and NSIS installer in `dist/`.

To run the application from source on Windows:

```powershell
npm start
```

## Troubleshooting

### “Blender not found”

Install Blender, restart the application, and make sure `blender` is available
on `PATH`. On Windows, the application also checks common `Program Files`
installation directories.

On Linux, verify Blender is discoverable with:

```bash
command -v blender
```

### A model does not preview correctly

Confirm that the file opens in Blender first. Missing external textures,
unsupported Blender data, or an incomplete asset can prevent a complete
preview. The original file is not changed by the checker.

### The AppImage will not start

Make sure it is executable:

```bash
chmod +x Deadfred-Blender-Checker-*.AppImage
```

Some Linux systems require FUSE for AppImages. If the AppImage reports a FUSE
error, install the FUSE compatibility package for your distribution or use the
`.deb` package on Debian-based systems.

## Technology

This application is built with:

- Electron
- Electron Builder
- Three.js
- Blender Python scripts for metadata extraction and GLB export

## License

No license has currently been specified for this project. Contact the
repository owner before redistributing or incorporating the source into
another project.
