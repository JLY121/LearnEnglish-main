export const AboutPage = () => {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <section className="rounded-2xl border border-stone-200/80 bg-white p-8 dark:border-slate-800 dark:bg-neutral-900/90">
        <h1 className="text-3xl font-semibold text-forest-900 dark:text-[#FFFBF0]">关于我们</h1>
        <p className="mt-4 leading-8 text-stone-700 dark:text-stone-300">
          我们希望通过 AI + 个性化学习路径，帮助你用更低门槛、更高效率持续提升英语能力。
          系统会根据学习历史和难度表现动态推荐内容。
        </p>
      </section>
    </main>
  )
}

