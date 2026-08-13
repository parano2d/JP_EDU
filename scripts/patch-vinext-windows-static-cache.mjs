import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "node_modules", "vinext", "dist", "server", "static-file-cache.js");
const original = 'relativePath: path.relative(base, batch[j]),';
const patched = 'relativePath: path.relative(base, batch[j]).split(path.sep).join("/"),';

if (!fs.existsSync(target)) {
  console.error("vinext 정적 파일 모듈을 찾지 못했습니다.");
  process.exit(1);
}

const source = fs.readFileSync(target, "utf8");
if (source.includes(patched)) process.exit(0);
if (!source.includes(original)) {
  console.error("vinext 버전이 바뀌어 Windows 호환 패치를 적용할 위치를 찾지 못했습니다.");
  process.exit(1);
}

fs.writeFileSync(target, source.replace(original, patched), "utf8");
console.log("vinext Windows 정적 파일 경로 호환 패치를 적용했습니다.");
