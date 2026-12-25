'use client'

import { useEffect } from "react"
import SoftOrb from "@/app/components/shared/SoftOrb"
import { motion, useMotionValue, useSpring } from "framer-motion"

export default function ParallaxBlob({ offsetFactor = 0.02, width, height, color, className }) {
    const x = useMotionValue(0)
    const y = useMotionValue(0)
    const springX = useSpring(x, { stiffness: 30, damping: 20 })
    const springY = useSpring(y, { stiffness: 30, damping: 20 })

    useEffect(() => {
        const move = (e) => {
            x.set((e.clientX - window.innerWidth / 2) * offsetFactor)
            y.set((e.clientY - window.innerHeight / 2) * offsetFactor)
        }
        window.addEventListener("mousemove", move, { passive: true })
        return () => window.removeEventListener("mousemove", move)
    }, [offsetFactor, x, y])

    return (
        <motion.div
            style={{ x: springX, y: springY }}
            className={`absolute pointer-events-none ${className}`}
        >
            <SoftOrb width={width} height={height} blur={120} color={color} className="relative" />
        </motion.div>
    )
}
