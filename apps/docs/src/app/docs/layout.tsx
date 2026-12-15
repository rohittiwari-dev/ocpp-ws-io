import { DocsLayout } from "fumadocs-ui/layouts/docs";
import {
  DocsSidebarItem,
  DocsSidebarSeparator,
} from "@/components/docs-sidebar";
import { baseOptions } from "@/lib/layout.shared";
import { source } from "@/lib/source";

export default function Layout({ children }: LayoutProps<"/docs">) {
  const { ...options } = baseOptions();
  return (
    <DocsLayout
      {...options}
      tree={source.getPageTree()}
      sidebar={{
        enabled: true,
        collapsible: true,
        components: {
          Item: DocsSidebarItem,
          Separator: DocsSidebarSeparator,
        },
      }}
      nav={{
        ...options.nav,
        transparentMode: "always",
      }}
      githubUrl="https://github.com/rohittiwari-dev/ocpp-ws-io"
    >
      {children}
    </DocsLayout>
  );
}
