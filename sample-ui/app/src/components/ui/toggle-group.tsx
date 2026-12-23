import * as React from "react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

// A Radix toggle group in the look's well; look.css paints the data-slot names.
type Old = { variant?: string; size?: string; spacing?: number }
function ToggleGroup({ variant: _v, size: _s, spacing: _g, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Root> & Old) {
  return <ToggleGroupPrimitive.Root data-slot="toggle-group" {...props} />
}
function ToggleGroupItem({ variant: _v, size: _s, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item> & Old) {
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" {...props} />
}
export { ToggleGroup, ToggleGroupItem }
