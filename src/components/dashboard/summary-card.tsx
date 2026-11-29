import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

type SummaryCardProps = {
    title: string;
    value: number | string;
    icon: LucideIcon;
    isCurrency?: boolean;
    isPercentage?: boolean;
    className?: string;
    valueClassName?: string;
}

export function SummaryCard({ title, value, icon: Icon, isCurrency = false, isPercentage = false, className, valueClassName }: SummaryCardProps) {
    
    const formattedValue = typeof value === 'string' 
        ? value
        : isCurrency
        ? value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : isPercentage
        ? `${value.toFixed(1)}%`
        : value.toString();
    
    return (
        <Card className="min-w-0 rounded-xl">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 px-3 pb-2 pt-3 sm:px-5 sm:pt-5">
                <CardTitle className="min-w-0 text-xs font-medium leading-snug text-muted-foreground sm:text-sm">{title}</CardTitle>
                <Icon aria-hidden="true" className={cn("h-4 w-4 shrink-0 text-primary", className)} />
            </CardHeader>
            <CardContent className="px-3 pb-3 sm:px-5 sm:pb-5">
                <div className={cn("break-words text-base font-semibold tabular-nums tracking-tight sm:text-2xl", valueClassName)}>
                    {formattedValue}
                </div>
            </CardContent>
        </Card>
    )
}
