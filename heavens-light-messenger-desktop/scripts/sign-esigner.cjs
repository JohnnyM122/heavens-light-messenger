// SPDX-License-Identifier: AGPL-3.0-or-later
// Custom electron-builder Windows signing hook for SSL.com eSigner (Cloud HSM) via CodeSignTool.
// Invoked automatically by electron-builder (v26+) via win.signtoolOptions.sign.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

function findJarInDir(dir) {
  const jarDir = path.join(dir, 'jar');
  if (!fs.existsSync(jarDir)) return null;
  const entries = fs.readdirSync(jarDir);
  const match = entries.find((name) => /^code_sign_tool.*\.jar$/i.test(name));
  return match ? path.join(jarDir, match) : null;
}

function findBundledJava(toolDir) {
  const exeName = process.platform === 'win32' ? 'java.exe' : 'java';
  const entries = fs.readdirSync(toolDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && /^(jdk|jre)/i.test(entry.name)) {
      const candidate = path.join(toolDir, entry.name, 'bin', exeName);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  if (process.env.JAVA_HOME) {
    const candidate = path.join(process.env.JAVA_HOME, 'bin', exeName);
    if (fs.existsSync(candidate)) return candidate;
  }
  return exeName;
}

function resolveCodeSignToolDir(appRoot) {
  const candidates = [
    process.env.CODE_SIGN_TOOL_PATH,
    process.env.SSL_COM_CODE_SIGN_TOOL_DIR,
    path.join(appRoot, 'tools', 'CodeSignTool'),
    path.join(appRoot, '..', 'heavens-light-messenger-desktop', 'tools', 'CodeSignTool'),
    path.join(appRoot, '..', 'tools', 'CodeSignTool')
  ].filter(Boolean);

  for (const rawDir of candidates) {
    const dir = path.resolve(rawDir);
    if (!fs.existsSync(dir)) continue;

    if (
      findJarInDir(dir) ||
      fs.existsSync(path.join(dir, 'CodeSignTool.bat')) ||
      fs.existsSync(path.join(dir, 'CodeSignTool.sh'))
    ) {
      return dir;
    }

    // Handle zip archives that extract into a versioned subfolder (e.g. CodeSignTool-v1.3.2-windows)
    const children = fs.readdirSync(dir, { withFileTypes: true });
    for (const child of children) {
      if (!child.isDirectory()) continue;
      const subDir = path.join(dir, child.name);
      if (
        findJarInDir(subDir) ||
        fs.existsSync(path.join(subDir, 'CodeSignTool.bat')) ||
        fs.existsSync(path.join(subDir, 'CodeSignTool.sh'))
      ) {
        return subDir;
      }
    }
  }

  return null;
}

module.exports = async function signWithESigner(configuration) {
  const filePath = configuration && configuration.path;
  if (!filePath) return;

  const lowerPath = filePath.toLowerCase();
  if ((lowerPath.endsWith('.appx') || lowerPath.endsWith('.msix')) && process.env.SSL_COM_SIGN_APPX !== 'true') {
    console.log(`[eSigner] Skipping Microsoft Store package (must be unsigned): ${path.basename(filePath)}`);
    return;
  }

  // Safeguard against double-signing (SHA-1 + SHA-256) which would consume 2x eSigner quota
  if (configuration.hash && configuration.hash.toLowerCase() !== 'sha256') {
    console.log(`[eSigner] Skipping non-SHA256 pass (${configuration.hash}) for ${path.basename(filePath)}`);
    return;
  }

  const username = process.env.SSL_COM_ESIGNER_USERNAME || process.env.ES_USERNAME;
  const password = process.env.SSL_COM_ESIGNER_PASSWORD || process.env.ES_PASSWORD;
  const credentialId = process.env.SSL_COM_ESIGNER_CREDENTIAL_ID || process.env.CREDENTIAL_ID;
  const totpSecret = process.env.SSL_COM_ESIGNER_TOTP_SECRET || process.env.ES_TOTP_SECRET;

  if (!username || !password || !credentialId || !totpSecret) {
    throw new Error(
      '[eSigner] Missing required credentials. Set SSL_COM_ESIGNER_USERNAME, SSL_COM_ESIGNER_PASSWORD, SSL_COM_ESIGNER_CREDENTIAL_ID, and SSL_COM_ESIGNER_TOTP_SECRET.'
    );
  }

  const appRoot = path.resolve(__dirname, '..');
  const toolDir = resolveCodeSignToolDir(appRoot);
  if (!toolDir) {
    throw new Error(
      '[eSigner] CodeSignTool not found. Run scripts/build-signed.ps1 (auto-downloads it) or download SSL.com CodeSignTool and set CODE_SIGN_TOOL_PATH.'
    );
  }

  const resolvedInput = path.resolve(filePath);
  const tmpOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esigner-out-'));
  const expectedSignedFile = path.join(tmpOutDir, path.basename(resolvedInput));

  const toolArgs = [
    'sign',
    `-username=${username}`,
    `-password=${password}`,
    `-credential_id=${credentialId}`,
    `-totp_secret=${totpSecret}`,
    `-input_file_path=${resolvedInput}`,
    `-output_dir_path=${tmpOutDir}`
  ];

  if (process.env.SSL_COM_ESIGNER_MALWARE_BLOCK === 'true') {
    toolArgs.push('-malware_block=true');
  }

  const toolEnv = {
    ...process.env,
    CODE_SIGN_TOOL_PATH: toolDir
  };

  console.log(`[eSigner] Signing ${path.basename(resolvedInput)} via SSL.com Cloud HSM...`);

  try {
    const jarPath = findJarInDir(toolDir);
    if (jarPath) {
      // Invoke Java directly without a shell so special characters in passwords (&, %, ^, !, etc.) are always safe.
      const javaBin = findBundledJava(toolDir);
      execFileSync(javaBin, ['-Xmx1024M', '-jar', jarPath, ...toolArgs], {
        cwd: toolDir,
        env: toolEnv,
        stdio: 'inherit',
        windowsHide: true
      });
    } else if (process.platform === 'win32') {
      const batPath = path.join(toolDir, 'CodeSignTool.bat');
      execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', batPath, ...toolArgs], {
        cwd: toolDir,
        env: toolEnv,
        stdio: 'inherit',
        windowsHide: true
      });
    } else {
      const shPath = path.join(toolDir, 'CodeSignTool.sh');
      execFileSync(shPath, toolArgs, {
        cwd: toolDir,
        env: toolEnv,
        stdio: 'inherit'
      });
    }

    if (!fs.existsSync(expectedSignedFile)) {
      throw new Error(`[eSigner] CodeSignTool completed but did not produce ${expectedSignedFile}`);
    }

    fs.copyFileSync(expectedSignedFile, resolvedInput);
    console.log(`[eSigner] Signed successfully: ${path.basename(resolvedInput)}`);
  } catch (err) {
    // Re-throw a sanitized error message so secrets in command arguments are never printed in logs.
    const status = typeof err.status === 'number' ? ` (exit code ${err.status})` : '';
    throw new Error(`[eSigner] Failed to sign ${path.basename(resolvedInput)}${status}. Check SSL.com eSigner credentials and CodeSignTool output above.`);
  } finally {
    fs.rmSync(tmpOutDir, { recursive: true, force: true });
  }
};
