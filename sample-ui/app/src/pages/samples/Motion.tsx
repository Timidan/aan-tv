import { MotionConfig } from "motion/react"
import { Crumb, Shell, Title } from "@/Shell"
import { captureLine } from "@/lib/data"
import { Variant } from "./motion/frame"
import { VariantA } from "./motion/A"
import { VariantB } from "./motion/B"
import { VariantC } from "./motion/C"

/* Five interactions, built three ways from the same capture. Motion's `reducedMotion="user"` drops every
   transform and layout animation when the reader has asked for reduced motion; opacity still resolves. */
export function MotionSamples() {
  return (
    <Shell>
      <MotionConfig reducedMotion="user">
        <Crumb items={[["AAN-TV", "/"], "Motion samples"]} />
        <Title sub={<>Five interactions, each built three ways from the same rows · {captureLine()}. Nothing loops, nothing bounces, nothing counts up. With reduced motion on, every move resolves at once.</>}>Motion samples</Title>
        <Variant letter="A" name="Motion Primitives" idea="Registry components on the Motion engine: morphing dialog, disclosure, animated group, in-view."><VariantA /></Variant>
        <Variant letter="B" name="Animate UI primitives" idea="Animated versions of the Radix primitives: dialog, collapsible, toggle group with a moving highlight."><VariantB /></Variant>
        <Variant letter="C" name="Motion engine, hand-built" idea="Shared-layout ids, layout animation and presence, written for these five moves and nothing else."><VariantC /></Variant>
      </MotionConfig>
    </Shell>
  )
}
