"use client";

import * as React from "react";

import { cn } from "@/utils/cn";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onWheel, ...props }, ref) => {
    // Browsers step a focused number field on scroll. Losing focus first keeps the value and
    // lets the page scroll. React's wheel listener is passive, so preventDefault cannot do it.
    function handleWheel(event: React.WheelEvent<HTMLInputElement>) {
      onWheel?.(event);
      if (type === "number") event.currentTarget.blur();
    }

    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          (type === "date" ||
            type === "datetime-local" ||
            type === "time" ||
            type === "month" ||
            type === "week") &&
            "[&::-webkit-calendar-picker-indicator]:ml-auto [&::-webkit-calendar-picker-indicator]:cursor-pointer",
          className,
        )}
        ref={ref}
        {...props}
        onWheel={handleWheel}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
