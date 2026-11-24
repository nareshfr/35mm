export default function GalaxyIcon({ className = "h-4 w-4", ...props }) {
  return (
    <span
      role="img"
      aria-label="Taste Galaxy"
      className={`inline-block shrink-0 bg-current [mask-image:url('/galaxy.png')] [-webkit-mask-image:url('/galaxy.png')] [mask-size:contain] [-webkit-mask-size:contain] [mask-repeat:no-repeat] [-webkit-mask-repeat:no-repeat] [mask-position:center] [-webkit-mask-position:center] ${className}`}
      {...props}
    />
  );
}
