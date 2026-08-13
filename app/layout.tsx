import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JP N3 EDU · 100일 일본어 학습",
  description: "어휘·한자·문법을 능동 회상과 간격 반복으로 학습하는 개인용 로컬 웹앱",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body>{children}</body></html>;
}
