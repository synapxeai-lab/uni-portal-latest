import { useState } from "react";
import { Printer, Receipt } from "lucide-react";

import type { PaymentAccount } from "@portal/shared/academics/payments";
import { periodLabel } from "@portal/shared/academics/terms";

import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { EmptyState } from "@/components/states/empty-state";
import { AppLoading } from "@/app/layouts";
import { QueryView } from "@/app/route-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useUniversityQuery } from "@/features/academics/api";
import { type Payment, PaymentHistory, ReportPaymentDialog } from "@/features/academics/components/payments";
import { Fact, formatRs, ordinal } from "@/features/academics/components/ui";
import { CHALLAN_STATUS } from "@/pages/university/fees-page";

interface MyChallans {
  account: PaymentAccount;
  student: { name: string; rollNo: string };
  challans: {
    id: number;
    amount: number;
    due: number;
    status: string;
    payments: Payment[];
    createdAt: Date;
    semester: number | null;
    registration: { semester: string; year: number };
  }[];
}

/** A student's fee challans: pay into the institute's account, then send the receipt for approval. */
export default function MyChallansPage() {
  const query = useUniversityQuery<MyChallans>("/my/challans");
  const [paying, setPaying] = useState<number | null>(null);
  return (
    <QueryView query={query} loading={<AppLoading />}>
      {({ account, student, challans }) => {
        const challan = challans.find((c) => c.id === paying);
        return (
          <PageContainer>
            <SectionHeader
              title="Fee challan"
              description="Pay the amount into the account below, then send the receipt. It's settled once an administrator approves it."
              breadcrumbs={[{ label: "Fee challan" }]}
              actions={
                challans.length > 0 ? (
                  <Button variant="outline" onClick={() => window.print()}>
                    <Printer /> Print
                  </Button>
                ) : undefined
              }
            />
            {challans.length === 0 ? (
              <EmptyState icon={Receipt} title="No challans yet" description="A challan is created when you register for courses." />
            ) : (
              challans.map((c) => {
                const rejected = c.status === "UNPAID" && c.payments[0]?.status === "REJECTED" ? c.payments[0] : null;
                return (
                  <Card key={c.id} className="flex flex-col gap-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-heading text-lg font-bold">
                        {periodLabel(c.registration)}
                        {c.semester ? ` · ${ordinal(c.semester)} semester` : ""}
                      </h2>
                      <Badge variant={CHALLAN_STATUS[c.status]?.variant ?? "secondary"}>{CHALLAN_STATUS[c.status]?.label ?? c.status}</Badge>
                    </div>
                    {rejected ? (
                      <div role="alert" className="rounded-md border border-destructive-border bg-destructive-soft px-4 py-3 text-sm text-destructive">
                        <strong>Your payment was rejected:</strong> {rejected.rejectReason}
                        <span className="block">Correct it and send the payment again.</span>
                      </div>
                    ) : null}
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                      <Fact label="Student">
                        {student.name} ({student.rollNo})
                      </Fact>
                      <Fact label={c.due > 0 && c.due < c.amount ? "Still due" : "Amount"}>
                        <span className="text-lg font-bold">{formatRs(c.due || c.amount)}</span>
                        {c.due > 0 && c.due < c.amount ? (
                          <span className="block text-xs text-muted-foreground">
                            of {formatRs(c.amount)}, {formatRs(c.amount - c.due)} paid
                          </span>
                        ) : null}
                      </Fact>
                      <Fact label="Issued">{c.createdAt.toLocaleDateString(undefined, { dateStyle: "medium" })}</Fact>
                      {c.status !== "UNPAID" ? null : account.number ? (
                        <>
                          {account.bankName ? <Fact label="Bank">{account.bankName}</Fact> : null}
                          {account.title ? <Fact label="Account title">{account.title}</Fact> : null}
                          <Fact label="Pay into account">
                            <span className="break-all font-mono">{account.number}</span>
                          </Fact>
                        </>
                      ) : (
                        <Fact label="Pay into account">Ask the office for the bank details.</Fact>
                      )}
                    </div>
                    <PaymentHistory payments={c.payments} own />
                    {c.status === "UNPAID" ? (
                      <Button className="self-start print:hidden" onClick={() => setPaying(c.id)}>
                        I&apos;ve paid this challan
                      </Button>
                    ) : null}
                  </Card>
                );
              })
            )}
            {challan ? <ReportPaymentDialog challan={challan} period={periodLabel(challan.registration)} onClose={() => setPaying(null)} /> : null}
          </PageContainer>
        );
      }}
    </QueryView>
  );
}
