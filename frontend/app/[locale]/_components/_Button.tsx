import { Link } from "../../../i18n/navigation";
import { Loader2, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cx } from "./_cx";
export { cx };
export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md";
export type ButtonTone = "default" | "danger" | "inverse";
const BASE =
  "inline-flex items-center justify-center gap-2 rounded-card text-control font-medium press disabled:pointer-events-none disabled:opacity-50";
const SIZES: Record<ButtonSize, string> = {
  sm: "h-[44px] px-3",
  md: "h-[44px] px-4",
};
const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-deep",
  secondary:
    "border border-rule-strong text-ink hover:border-accent hover:text-accent-deep",
  ghost: "text-ink-soft hover:bg-muted-soft hover:text-ink",
};
const DANGER: Record<ButtonVariant, string> = {
  primary: "bg-punch-ink text-white hover:bg-punch-900",
  secondary:
    "border border-punch-300 text-punch-ink hover:border-punch-ink hover:bg-punch-soft",
  ghost: "text-punch-ink hover:bg-punch-soft",
};
const INVERSE: Record<ButtonVariant, string> = {
  primary: "bg-paper text-cerulean-900 hover:bg-cerulean-100",
  secondary:
    "border border-cerulean-300/60 text-paper hover:border-paper hover:bg-cerulean-900/40",
  ghost: "text-cerulean-100 hover:bg-cerulean-900/50 hover:text-paper",
};
const TONES: Record<ButtonTone, Record<ButtonVariant, string>> = {
  default: VARIANTS,
  danger: DANGER,
  inverse: INVERSE,
};
function shadowFor(variant: ButtonVariant, elevated: boolean): string {
  return elevated && variant === "primary" ? "shadow-plate" : "";
}
export function buttonClasses({
  variant = "primary",
  size = "md",
  tone = "default",
  elevated = true,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  tone?: ButtonTone;
  elevated?: boolean;
  className?: string;
} = {}): string {
  return cx(
    BASE,
    SIZES[size],
    TONES[tone][variant],
    shadowFor(variant, elevated),
    className,
  );
}
function Glyph({ icon: Icon, loading }: { icon?: LucideIcon; loading?: boolean }) {
  if (loading) {
    return (
      <Loader2
        aria-hidden="true"
        className="h-4 w-4 shrink-0 animate-spin"
        strokeWidth={1.75}
      />
    );
  }
  if (!Icon) return null;
  return <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />;
}
interface ButtonChrome {
  variant?: ButtonVariant;
  size?: ButtonSize;
  tone?: ButtonTone;
  elevated?: boolean;
  icon?: LucideIcon;
  iconPosition?: "start" | "end";
  className?: string;
  children?: ReactNode;
}
export type ButtonProps = ButtonChrome &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "type"> & {
    type?: "button" | "submit" | "reset";
    loading?: boolean;
  };
export function Button({
  variant = "primary",
  size = "md",
  tone = "default",
  elevated = true,
  icon,
  iconPosition = "start",
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  const glyph = <Glyph icon={icon} loading={loading} />;
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, tone, elevated, className })}
      {...props}
    >
      {iconPosition === "start" && glyph}
      {children}
      {iconPosition === "end" && glyph}
    </button>
  );
}
type LinkChrome = Omit<ButtonChrome, "loading">;
export type ButtonLinkProps = LinkChrome &
  Omit<ComponentProps<typeof Link>, "className" | "children">;
export function ButtonLink({
  variant = "primary",
  size = "md",
  tone = "default",
  elevated = true,
  icon,
  iconPosition = "start",
  className,
  children,
  ...props
}: ButtonLinkProps) {
  const glyph = <Glyph icon={icon} />;
  return (
    <Link className={buttonClasses({ variant, size, tone, elevated, className })} {...props}>
      {iconPosition === "start" && glyph}
      {children}
      {iconPosition === "end" && glyph}
    </Link>
  );
}
const ICON_SIZES: Record<ButtonSize, string> = {
  sm: "h-[44px] w-[44px]",
  md: "h-[44px] w-[44px]",
};
export type IconButtonProps = {
  label: string;
  icon: LucideIcon;
  variant?: ButtonVariant;
  size?: ButtonSize;
  tone?: ButtonTone;
  elevated?: boolean;
  className?: string;
  type?: "button" | "submit" | "reset";
} & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "className" | "children" | "aria-label" | "type"
>;
export function IconButton({
  label,
  icon: Icon,
  variant = "ghost",
  size = "md",
  tone = "default",
  elevated = true,
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex items-center justify-center rounded-card press disabled:pointer-events-none disabled:opacity-50",
        ICON_SIZES[size],
        tone === "danger" ? DANGER[variant] : VARIANTS[variant],
        shadowFor(variant, elevated),
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
    </button>
  );
}
