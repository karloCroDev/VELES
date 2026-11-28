import * as React from "react";
import { cn } from "@/lib/utils";

export interface CodeBlockProps extends React.HTMLAttributes<HTMLPreElement> {
  label?: string;
}

const CodeBlock = React.forwardRef<HTMLPreElement, CodeBlockProps>(
  ({ className, label, children, ...props }, ref) => (
    <div className="w-full overflow-hidden rounded-[6px] bg-surface-dark text-on-dark">
      {label && (
        <div className="flex items-center justify-between border-b border-charcoal px-5 py-2 text-[12px] font-semibold uppercase leading-[1.33] text-stone">
          <span>{label}</span>
          <span className="font-mono text-[11px] lowercase text-ash">
            groth16 · sepolia
          </span>
        </div>
      )}
      <pre
        ref={ref}
        className={cn(
          "overflow-x-auto px-5 py-4 font-mono text-[14px] font-normal leading-[1.43] text-on-dark",
          className
        )}
        {...props}
      >
        <code>{children}</code>
      </pre>
    </div>
  )
);
CodeBlock.displayName = "CodeBlock";

const InlineCode = React.forwardRef<
  HTMLElement,
  React.HTMLAttributes<HTMLElement>
>(({ className, ...props }, ref) => (
  <code
    ref={ref}
    className={cn(
      "rounded-[2px] bg-surface-soft px-1.5 py-0.5 font-mono text-[14px] font-medium leading-[1.43] text-ink",
      className
    )}
    {...props}
  />
));
InlineCode.displayName = "InlineCode";

export { CodeBlock, InlineCode };
