import { cn } from "@/lib/utils";

type LoadingDotsProps = {
  /** Tailwind size class for each dot, e.g. "size-2" (default) or "size-4". */
  dotClassName?: string;
};

const DELAYS = ["[animation-delay:-0.3s]", "[animation-delay:-0.13s]", ""];

export const LoadingDots = ({ dotClassName = "size-2" }: LoadingDotsProps) => (
  <div className="flex items-center justify-center space-x-2">
    {DELAYS.map((delay, i) => (
      <div key={i} className={cn("animate-bounce rounded-full bg-current", dotClassName, delay)} />
    ))}
  </div>
);
