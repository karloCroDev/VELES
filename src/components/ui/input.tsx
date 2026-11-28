import * as React from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-[6px] border border-hairline bg-surface-card px-3 py-2 font-sans text-[16px] font-normal leading-[1.5] text-ink placeholder:text-mute focus-visible:border-2 focus-visible:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)] disabled:cursor-not-allowed disabled:bg-surface-soft disabled:text-ash",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

const SearchInput = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<"input">
>(({ className, ...props }, ref) => {
  return (
    <div className="relative flex items-center w-full">
      <Search
        className="pointer-events-none absolute left-3 size-4 text-mute"
        aria-hidden="true"
      />
      <Input ref={ref} type="search" className={cn("pl-9", className)} {...props} />
    </div>
  );
});
SearchInput.displayName = "SearchInput";

export { Input, SearchInput };
