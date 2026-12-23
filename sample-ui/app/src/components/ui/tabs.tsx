import * as React from "react"
import { Tabs as TabsPrimitive } from "radix-ui"

// Radix tabs in the look's well (look.css paints the data-slot names): the chosen tab stands up as a paper key.
function Tabs({ className = "", ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={`grid gap-5 ${className}`} {...props} />
}
function TabsList({ className, variant: _variant, ...props }: React.ComponentProps<typeof TabsPrimitive.List> & { variant?: string }) {
  return <TabsPrimitive.List data-slot="tabs-list" className={className} {...props} />
}
function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger data-slot="tabs-trigger" className={className} {...props} />
}
function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={className} {...props} />
}
export { Tabs, TabsList, TabsTrigger, TabsContent }
