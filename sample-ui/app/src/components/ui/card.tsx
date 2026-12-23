import * as React from "react"

// The old card is now ticket paper.
function Card({ className = "", ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card" className={`lk-paper ${className}`} data-flush {...props} />
}
function CardContent({ className = "", ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={`px-6 py-5 ${className}`} {...props} />
}
export { Card, CardContent }
