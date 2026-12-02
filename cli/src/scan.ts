import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { solidityFiles } from "./files.js";

export const RULES = {
  UNGUARDED_PRECOMPILE: "low-level precompile call without a return-length guard",
  KEYSTATUS_NO_POP: "pqcKeyStatus read without checking proof of possession",
  PQ_UNBOUND_MESSAGE: "pqcVerify caller without chainid / address(this) / nonce binding",
  WEAK_RANDOMNESS: "randomness derived from block data",
} as const;

export type Rule = keyof typeof RULES;

export interface Finding {
  rule: Rule;
  file: string;
  line: number;
  detail: string;
}

/** Blanks comments while keeping string literals and line numbers intact. */
export function stripComments(source: string): string {
  return source.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (match, literal?: string) => literal ?? match.replace(/[^\n]/g, " "));
}

interface Block {
  header: string;
  body: string;
  start: number;
}

function blocks(source: string, keyword: RegExp): Block[] {
  const out: Block[] = [];
  for (const m of source.matchAll(keyword)) {
    const open = source.indexOf("{", m.index);
    const semi = source.indexOf(";", m.index);
    if (open < 0 || (semi >= 0 && semi < open)) continue; // declaration without a body
    let depth = 0;
    let end = open;
    for (; end < source.length; end++) {
      if (source[end] === "{") depth++;
      else if (source[end] === "}" && --depth === 0) break;
    }
    out.push({ header: source.slice(m.index, open), body: source.slice(open, end + 1), start: m.index });
  }
  return out;
}

const PRECOMPILE_LITERAL = /\b0x0*(?:901|a01|a02|b01|b02|c01)\b/i;
const PRECOMPILE_METHOD = /\b(pqcVerify|pqcKeyStatus|aiRiskScore|aiAnomalyCheck|rlConsensusParams|encodeVerify)\b|\w*[Pp]recompile\w*\s*\.\s*(?:staticcall|call)\b/;
const LOW_LEVEL_CALL = /\.(?:staticcall|call)\s*(?:\{[^}]*\})?\s*\(|\b(?:staticcall|call)\s*\(\s*gas/;

export function precompileConstants(sources: string[]): string[] {
  const names = new Set<string>();
  for (const s of sources) {
    for (const m of s.matchAll(/\bconstant\s+(\w+)\s*=\s*([^;]+);/g)) {
      if (PRECOMPILE_LITERAL.test(m[2])) names.add(m[1]);
    }
  }
  return [...names];
}

export function scanSource(file: string, raw: string, constants: string[] = precompileConstants([raw])): Finding[] {
  const source = stripComments(raw);
  const findings: Finding[] = [];
  const line = (index: number) => source.slice(0, index).split("\n").length;
  const add = (rule: Rule, index: number, detail: string) => findings.push({ rule, file, line: line(index), detail });
  const constant = constants.length ? new RegExp(`\\b(?:${constants.join("|")})\\b`) : null;
  const wrappers = blocks(source, /\b(?:library|interface)\s+\w+/g);
  const inWrapper = (i: number) => wrappers.some((w) => i > w.start && i < w.start + w.header.length + w.body.length);

  for (const fn of blocks(source, /\b(?:function\s+\w+|constructor|fallback|receive)\s*\(/g)) {
    const text = fn.header + fn.body;
    const name = /function\s+(\w+)/.exec(fn.header)?.[1] ?? fn.header.split("(")[0].trim();

    if (LOW_LEVEL_CALL.test(fn.body) && (PRECOMPILE_LITERAL.test(text) || PRECOMPILE_METHOD.test(fn.body) || constant?.test(fn.body))) {
      const guarded = /\.length\s*(?:[<>]=?|[=!]=)|(?:[<>]=?|[=!]=)\s*[\w.]+\.length\b|returndatasize\s*\(/.test(fn.body);
      // Inspecting the reply only when one exists is the bypass itself, not a guard.
      const skipsEmpty = /\bif\s*\([^;{]*\.length\s*(?:>|!=)\s*0\s*(?:\)|&&)|\brequire\s*\([^;]*\.length\s*==\s*0\s*\|\||\.length\s*==\s*0\s*\)\s*\{?\s*return\s+true\b/.test(fn.body);
      if (!guarded || skipsEmpty) add("UNGUARDED_PRECOMPILE", fn.start, `${name}: an inactive precompile returns empty success`);
    }

    const readsKey = /\.pqcKeyStatus\s*\(|pqcKeyStatus\.selector|pqcKeyStatus\s*\(\s*address\s*\)/.test(fn.body) ||
      /\bFailClosedPQ\s*\.\s*keyStatus\s*\(/.test(fn.body);
    if (readsKey && !/possession|proven/i.test(fn.body)) {
      add("KEYSTATUS_NO_POP", fn.start, `${name}: a registered key is not necessarily a proven one`);
    }

    const verifies = /\.pqcVerify\s*\(|pqcVerify\.selector|["']pqcVerify\(|\bFailClosedPQ\s*\.\s*(?:verify(?:At)?|isValid(?:At)?|encodeVerify)\s*\(/.test(fn.body);
    if (verifies && !inWrapper(fn.start)) {
      const missing = [
        ["chainid", /\bchainid\b/],
        ["address(this)", /address\s*\(\s*this\s*\)/],
        ["nonce", /nonce/i],
      ].filter(([, re]) => !(re as RegExp).test(source)).map(([label]) => label);
      if (missing.length) add("PQ_UNBOUND_MESSAGE", fn.start, `${name}: signed message may be replayable, no ${missing.join(", ")}`);
    }

    const hashesBlock = /keccak256\s*\([^;]*\bblock\.(?:timestamp|prevrandao|difficulty|number)\b/.test(fn.body);
    const looksRandom = /%/.test(fn.body) || /rand|lottery|winner|seed|draw/i.test(name);
    if ((hashesBlock && looksRandom) || /\bblockhash\s*\(/.test(fn.body)) {
      add("WEAK_RANDOMNESS", fn.start, `${name}: block values are predictable and BLOCKHASH may return zero`);
    }
  }
  return findings;
}

const SKIP = new Set(["lib", "node_modules", "out", "cache", "broadcast", "artifacts", "test", ".git"]);

export function scanDir(dir: string): { files: number; findings: Finding[] } {
  const root = resolve(dir);
  const paths = solidityFiles(root, SKIP);
  const sources = paths.map((p) => readFileSync(p, "utf8"));
  const constants = precompileConstants(sources.map(stripComments));
  return { files: paths.length, findings: paths.flatMap((p, i) => scanSource(relative(root, p), sources[i], constants)) };
}

function projectDirs(dir: string): string[] {
  return readdirSync(dir)
    .map((n) => join(dir, n))
    .filter((p) => statSync(p).isDirectory());
}

/** True when the directory holds several independent projects. */
export function isMultiRepo(dir: string): boolean {
  const markers = [".git", "foundry.toml", "hardhat.config.js", "hardhat.config.ts"];
  return projectDirs(resolve(dir)).filter((p) => markers.some((m) => existsSync(join(p, m)))).length > 1;
}

export function scanAggregate(dir: string) {
  const repos = projectDirs(resolve(dir)).map(scanDir);
  const rules = Object.fromEntries(
    (Object.keys(RULES) as Rule[]).map((rule) => {
      const hits = repos.map((r) => r.findings.filter((f) => f.rule === rule).length);
      return [rule, { repos: hits.filter((n) => n > 0).length, candidates: hits.reduce((a, b) => a + b, 0) }];
    }),
  ) as Record<Rule, { repos: number; candidates: number }>;
  return {
    repos: repos.length,
    reposWithSolidity: repos.filter((r) => r.files > 0).length,
    files: repos.reduce((a, r) => a + r.files, 0),
    reposWithCandidates: repos.filter((r) => r.findings.length > 0).length,
    rules,
  };
}

const CAVEAT = "Static heuristics: these are candidates to review, not confirmed vulnerabilities.";

export function formatScan(result: ReturnType<typeof scanDir>): string {
  const lines = result.findings.map((f) => `${f.rule}  ${f.file}:${f.line}\n    ${f.detail}`);
  lines.push(`${result.findings.length} candidate(s) in ${result.files} Solidity file(s).`, CAVEAT);
  return lines.join("\n");
}

export function formatAggregate(result: ReturnType<typeof scanAggregate>): string {
  const lines = [`${result.repos} repositories (${result.reposWithSolidity} with Solidity, ${result.files} files)`,
    `${result.reposWithCandidates} with at least one candidate`, ""];
  for (const [rule, c] of Object.entries(result.rules)) {
    lines.push(`${rule.padEnd(22)} ${String(c.repos).padStart(4)} repos ${String(c.candidates).padStart(5)} candidates  ${RULES[rule as Rule]}`);
  }
  lines.push("", CAVEAT);
  return lines.join("\n");
}
