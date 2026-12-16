import { Link } from "../../../i18n/navigation";
import { Loader2, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cx } from "./_cx";

export { cx };

/**
 * The one button.
 *
 * There were five primary recipes, four secondary recipes and three danger
 * recipes across the app, so the same action could arrive navy in one panel and
 * red in another. This is the single vocabulary:
 *
 *   primary    the one action a surface exists for
 *   secondary  a real alternative (Cancel, Compare, Download format)
 *   ghost      navigation and tertiary actions (Back, Report, Close)
 *
 * Destructive intent is a `tone`, not a fourth variant: a red fill is still a
 * primary action, it just says what it will do. `inverse` is the same idea for
 * a navy ground (the hero, the export preview's title bar): the primary becomes
 * a paper plate, because white-on-navy is the most contrast a dark surface can
 * offer, and a cerulean fill there competes with the ground it sits on.
 *
 * Heights are 40/44px so the same component is a touch target on a phone and a
 * comfortable control on desktop. A filled variant stands on `shadow-plate` and
 * presses 1px into the page on `:active` (`.press`); secondary and ghost stay
 * flat, because a hairline has no thickness to lift. Focus comes from the
 * global `:focus-visible` rule in `globals.css`; never suppress it here.
 *
 * `elevated={false}` is the one exception, and it is about the surface rather
 * than the control: depth does not stack. A filled button inside a card that
 * already stands on a rung casts a second plate a pixel below the first, which
 * on a tinted body reads as a smudge under the fill and not as height. The fill,
 * the hairline and the 1px `:active` press still say "button"; only the shadow
 * goes. Pass the class instead and it loses: `.shadow-plate` is hand-written in
 * `@layer utilities`, after Tailwind's own, so `shadow-none` never wins.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md";
export type ButtonTone = "default" | "danger" | "inverse";

/** `cx` comes from `_cx` and is re-exported above, for the call sites that
 *  already import it from here. */

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-card text-control font-medium press disabled:pointer-events-none disabled:opacity-50";

const SIZES: Record<ButtonSize, string> = {
  sm: "h-[44px] px-3",
  md: "h-[44px] px-4",
};

const VARIANTS: Record<ButtonVariant, string> = {
  /** A filled control stands on the plate rung (see `shadowFor`); a press drops it to the pressed one. */
  primary: "bg-accent text-white hover:bg-accent-deep",
  secondary:
    "border border-rule-strong text-ink hover:border-accent hover:text-accent-deep",
  ghost: "text-ink-soft hover:bg-muted-soft hover:text-ink",
};

/** `punch-ink` is the palette's readable red (5.9:1 on paper). */
const DANGER: Record<ButtonVariant, string> = {
  primary: "bg-punch-ink text-white hover:bg-punch-900",
  secondary:
    "border border-punch-300 text-punch-ink hover:border-punch-ink hover:bg-punch-soft",
  ghost: "text-punch-ink hover:bg-punch-soft",
};

/** For navy grounds. The primary is a paper plate; the other two are hairlines. */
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

/**
 * The plate shadow is a property of the fill, not of the colour: a `primary` in
 * any tone is the one variant with a thickness to lift, so only it casts. Kept
 * out of the tone tables because `elevated={false}` has to be able to take it
 * away without every entry being written twice.
 */
function shadowFor(variant: ButtonVariant, elevated: boolean): string {
  return elevated && variant === "primary" ? "shadow-plate" : "";
}

/**
 * The class recipe, for the rare control that has to stay a native element
 * (a `<summary>`, a file input's label) but must still look like a button.
 */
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
  /** `false` drops the plate a filled control casts — for a button on a card
   *  that already stands on a rung. See the note at the top of this file. */
  elevated?: boolean;
  icon?: LucideIcon;
  iconPosition?: "start" | "end";
  className?: string;
  children?: ReactNode;
}

export type ButtonProps = ButtonChrome &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "type"> & {
    type?: "button" | "submit" | "reset";
    /** Disables the control, sets `aria-busy`, and swaps the icon for a spinner. */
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

/** Navigation stays a link: `Button` is for actions, `ButtonLink` is for places. */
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
  /** The accessible name. Also used as the pointer tooltip, never as a visual label. */
  label: string;
  icon: LucideIcon;
  variant?: ButtonVariant;
  size?: ButtonSize;
  tone?: ButtonTone;
  /** Same lever as `Button`: a filled square on a card that already stands on a
   *  rung keeps the fill and gives up the plate. */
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
