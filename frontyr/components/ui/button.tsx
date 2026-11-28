import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 outline-none focus-visible:ring-4 focus-visible:ring-ring/30",
  {
    variants: {
      variant: {
        primary: "bg-brand-gradient text-white shadow-[0_10px_24px_-12px_rgba(95,154,28,0.9)] hover:brightness-105",
        secondary: "bg-white text-foreground border border-border shadow-sm hover:bg-brand-50",
        soft: "bg-brand-50 text-brand-800 hover:bg-brand-100",
        ghost: "text-foreground hover:bg-black/5",
        dark: "bg-[#16210c] text-white hover:bg-[#22301a]",
        danger: "bg-red-50 text-red-600 hover:bg-red-100",
      },
      size: {
        sm: "h-8 rounded-xl px-3 text-xs [&_svg]:size-3.5",
        md: "h-11 rounded-2xl px-4 text-sm [&_svg]:size-4",
        lg: "h-14 rounded-[20px] px-6 text-base [&_svg]:size-5",
        icon: "size-10 rounded-2xl [&_svg]:size-5",
        iconSm: "size-8 rounded-xl [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = "button", ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";

export { buttonVariants };
