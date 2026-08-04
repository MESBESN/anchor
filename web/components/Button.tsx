import { ButtonHTMLAttributes, forwardRef, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger-ghost";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  block?: boolean;
  icon?: ReactNode;
};

const variantClass: Record<Variant, string> = {
  primary: "btn-primary",
  secondary: "btn-secondary",
  ghost: "btn-ghost",
  "danger-ghost": "btn-danger-ghost",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", block, icon, className, children, ...rest },
  ref,
) {
  const classes = ["btn", variantClass[variant], block ? "btn-block" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <button ref={ref} className={classes} {...rest}>
      {icon}
      {children}
    </button>
  );
});

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  icon: ReactNode;
};

/** Icon-only control. `label` is required and becomes the accessible name. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={["icon-btn", className].filter(Boolean).join(" ")}
      aria-label={label}
      {...rest}
    >
      {icon}
    </button>
  );
});
