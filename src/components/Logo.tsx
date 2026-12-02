/**
 * Logo em texto. Para usar uma imagem, coloque o arquivo em public/logo.png
 * e troque o conteúdo por <img src="/logo.png" alt="GUSSEN & GAL STORE" />.
 */
export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const text = size === 'lg' ? 'text-4xl sm:text-6xl' : 'text-xl sm:text-2xl';
  return (
    <span className={`heading inline-flex flex-wrap items-baseline justify-center gap-x-[0.3em] leading-none ${text}`}>
      <span className="bg-gradient-to-r from-neon-soft via-neon to-violet-deep bg-clip-text text-transparent drop-shadow-[0_0_12px_rgb(168_85_247/0.6)]">
        GUSSEN &amp; GAL
      </span>
      <span className="text-white/90">STORE</span>
    </span>
  );
}
