"use client";

import Navbar from "@/components/Navbar";
import SearchForm from "@/components/SearchForm";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white">
      <Navbar />

      <main className="pt-14">
        <section className="mx-auto flex min-h-[calc(100vh-56px)] w-full max-w-6xl flex-col justify-center px-6 py-12">
          <div className="mx-auto w-full max-w-4xl text-center">
            <p className="text-sm font-medium uppercase tracking-[0.24em] text-blue-700">
              DeepfakePaperScout
            </p>

            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-gray-950 sm:text-5xl">
              本地论文库检索与 AI 相关性判断
            </h1>

            <p className="mx-auto mt-5 max-w-3xl text-lg leading-8 text-gray-600">
              输入关键词、年份范围和具体研究需求，系统将从本地论文库中检索相关论文，并在结果页进行 AI 相关性分析。
            </p>
          </div>

          <div className="mx-auto mt-10 w-full max-w-4xl">
            <SearchForm />
          </div>
        </section>
      </main>
    </div>
  );
}
