"use client";

import Link from "next/link";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import { ChevronUp, LogOut, Settings2, Shield } from "lucide-react";


export function UserNav() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    try {
      await logout();
      router.push('/login');
    } catch (error) {
      console.error("Failed to log out", error);
    }
  };

  if (loading) return <span role="status" className="text-sm text-muted-foreground">Restaurando sessão…</span>;

  if (!user) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <Button variant="ghost" size="sm" className="min-h-10" onClick={() => router.push('/login')}>Entrar</Button>
        <Button variant="secondary" size="sm" className="min-h-10" onClick={() => router.push('/signup')}>Cadastrar</Button>
      </div>
    );
  }

  const isGodMode = user.email === "joeltere9@gmail.com";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label="Abrir menu da conta"
          className="h-11 min-w-11 gap-2 rounded-lg px-1.5 hover:bg-muted lg:h-auto lg:w-full lg:justify-start lg:py-2"
        >
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="bg-secondary text-sm font-semibold text-foreground">
              {user.email?.charAt(0).toUpperCase() || "B"}
            </AvatarFallback>
          </Avatar>

          <span className="hidden min-w-0 flex-1 text-left lg:block">
            <span className="block truncate text-sm font-medium">Minha conta</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {user.email}
            </span>
          </span>

          <ChevronUp aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground lg:block" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="w-64 max-w-[calc(100vw-2rem)] rounded-xl p-2" align="end" forceMount>
        <DropdownMenuLabel className="font-normal">
          <div className="flex min-w-0 flex-col gap-1 py-1">
            <p className="text-sm font-medium">Minha conta</p>
            <p className="break-all text-xs leading-5 text-muted-foreground">
              {user.email}
            </p>
            {isGodMode && (
              <p className="flex items-center gap-1.5 pt-1 text-xs font-semibold text-primary">
                <Shield aria-hidden="true" className="size-3.5" /> GOD MODE
              </p>
            )}
          </div>
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href="/dashboard/configuracoes" className="min-h-11 gap-2">
              <Settings2 aria-hidden="true" className="size-4" />
              Configurações
            </Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={handleLogout}
          className="min-h-11 gap-2 text-perda focus:bg-perda/10 focus:text-perda"
        >
          <LogOut aria-hidden="true" className="size-4" />
          <span>Sair da conta</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
