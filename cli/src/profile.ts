import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { solidityFiles } from "./files.js";

export const HELPER_FILE = "PortcheckProfile.sol";

// Injected into the temporary project copy. The address check happens at run time,
// so mocks aimed at constants, immutables or computed addresses are all caught.
export const HELPER_SOURCE = `// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;

interface IPortcheckVm {
    function etch(address target, bytes calldata code) external;
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
    function mockCall(address callee, uint256 value, bytes calldata data, bytes calldata returnData) external;
    function mockCall(address callee, bytes4 data, bytes calldata returnData) external;
    function mockCall(address callee, uint256 value, bytes4 data, bytes calldata returnData) external;
    function mockCallRevert(address callee, bytes calldata data, bytes calldata revertData) external;
    function mockCallRevert(address callee, uint256 value, bytes calldata data, bytes calldata revertData) external;
    function mockCallRevert(address callee, bytes4 data, bytes calldata revertData) external;
    function mockCallRevert(address callee, uint256 value, bytes4 data, bytes calldata revertData) external;
    function mockCalls(address callee, bytes calldata data, bytes[] calldata returnData) external;
    function mockCalls(address callee, uint256 value, bytes calldata data, bytes[] calldata returnData) external;
    function mockFunction(address callee, address target, bytes calldata data) external;
    function label(address account, string calldata newLabel) external;
}

// On mainnet these addresses have no precompile behind them, so mocking them is a no-op.
library PortcheckProfile {
    IPortcheckVm private constant VM = IPortcheckVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    // The label shows up in the test results, which is how a disabled mock gets noticed.
    function off(address a) private returns (bool disabled) {
        uint160 n = uint160(a);
        disabled = n == 0x0901 || n == 0x0a01 || n == 0x0a02 || n == 0x0b01 || n == 0x0b02 || n == 0x0c01;
        if (disabled) VM.label(a, "portcheck:neutralised");
    }

    function etch(address t, bytes memory code) internal { if (!off(t)) VM.etch(t, code); }
    function mockCall(address c, bytes memory d, bytes memory r) internal { if (!off(c)) VM.mockCall(c, d, r); }
    function mockCall(address c, uint256 v, bytes memory d, bytes memory r) internal { if (!off(c)) VM.mockCall(c, v, d, r); }
    function mockCall(address c, bytes4 d, bytes memory r) internal { if (!off(c)) VM.mockCall(c, d, r); }
    function mockCall(address c, uint256 v, bytes4 d, bytes memory r) internal { if (!off(c)) VM.mockCall(c, v, d, r); }
    function mockCallRevert(address c, bytes memory d, bytes memory r) internal { if (!off(c)) VM.mockCallRevert(c, d, r); }
    function mockCallRevert(address c, uint256 v, bytes memory d, bytes memory r) internal { if (!off(c)) VM.mockCallRevert(c, v, d, r); }
    function mockCallRevert(address c, bytes4 d, bytes memory r) internal { if (!off(c)) VM.mockCallRevert(c, d, r); }
    function mockCallRevert(address c, uint256 v, bytes4 d, bytes memory r) internal { if (!off(c)) VM.mockCallRevert(c, v, d, r); }
    function mockCalls(address c, bytes memory d, bytes[] memory r) internal { if (!off(c)) VM.mockCalls(c, d, r); }
    function mockCalls(address c, uint256 v, bytes memory d, bytes[] memory r) internal { if (!off(c)) VM.mockCalls(c, v, d, r); }
    function mockFunction(address c, address t, bytes memory d) internal { if (!off(c)) VM.mockFunction(c, t, d); }
}
`;

const MOCKERS = "etch|mockCall|mockCallRevert|mockCalls|mockFunction";

export function vmNames(sources: string[]): string[] {
  const names = new Set(["vm", "VM", "cheats", "hevm"]);
  for (const source of sources) {
    for (const m of source.matchAll(/\bI?Vm(?:Safe)?\s+(?:(?:public|private|internal|constant|immutable)\s+)*(\w+)\s*=/g)) {
      names.add(m[1]);
    }
  }
  return [...names];
}

export function rewriteSource(source: string, importPath: string, names: string[]): { source: string; rewrites: number } {
  const call = new RegExp(`(?<![\\w.])(?:${names.join("|")})\\s*\\.\\s*(${MOCKERS})\\s*\\(`, "g");
  let rewrites = 0;
  const body = source.replace(call, (_m, fn: string) => {
    rewrites++;
    return `PortcheckProfile.${fn}(`;
  });
  if (rewrites === 0) return { source, rewrites };
  const statement = `\nimport {PortcheckProfile} from "${importPath}";`;
  const pragma = /pragma\s+solidity[^;]*;/;
  return { source: pragma.test(body) ? body.replace(pragma, (p) => p + statement) : statement + "\n" + body, rewrites };
}

/** Turns a project copy into its mainnet profile in place. */
export function applyMainnetProfile(root: string): { rewrites: number; warnings: string[] } {
  const files = solidityFiles(root, new Set(["lib", "node_modules", "out", "cache", ".git"]));
  const sources = files.map((f) => readFileSync(f, "utf8"));
  const names = vmNames(sources);
  const warnings: string[] = [];
  let rewrites = 0;
  files.forEach((file, i) => {
    let importPath = relative(dirname(file), join(root, HELPER_FILE)).replaceAll("\\", "/");
    if (!importPath.startsWith(".")) importPath = `./${importPath}`;
    const result = rewriteSource(sources[i], importPath, names);
    if (result.rewrites > 0) writeFileSync(file, result.source);
    rewrites += result.rewrites;
    const rel = relative(root, file);
    if (/\bdeployCodeTo\s*\(/.test(sources[i])) warnings.push(`${rel}: deployCodeTo is not neutralised`);
    if (/\bcreate(?:Select)?Fork\s*\(/.test(sources[i])) warnings.push(`${rel}: fork tests are not profiled`);
  });
  // "wx" refuses to follow a symlink a project might ship under the helper's name.
  writeFileSync(join(root, HELPER_FILE), HELPER_SOURCE, { flag: "wx" });
  if (rewrites === 0) {
    warnings.push("no mock cheatcodes found: both profiles run identically, so a pass says nothing about mainnet");
  }
  return { rewrites, warnings };
}
