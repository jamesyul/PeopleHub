using System.Globalization;
using PeopleHub.Core.Pay;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace PeopleHub.Api.Pay;

/// <summary>Who the payslip is for, as printed on it.</summary>
public sealed record PayslipPerson(string Name, string EmployeeNumber, string? JobTitle, string? OrgName, string? MaskedIban);

/// <summary>
/// Renders a payslip PDF on download from stored figures (QuestPDF Community licence, user decision D8).
/// Text follows the reader's language; every page says it is test data.
/// </summary>
public static class PayslipPdf
{
    private static readonly Dictionary<string, Dictionary<string, string>> Texts = new()
    {
        ["en"] = new()
        {
            ["title"] = "Payslip", ["period"] = "Pay period", ["employee"] = "Employee", ["number"] = "Employee number",
            ["job"] = "Job", ["org"] = "Organization", ["account"] = "Paid to", ["concept"] = "Item", ["amount"] = "Amount",
            ["gross"] = "Gross pay", ["tax"] = "Income tax withholding", ["ss"] = "Social security", ["net"] = "Net pay",
            ["issued"] = "Issued", ["fake"] = "TEST DATA - PeopleHub demo, not a real document",
        },
        ["es"] = new()
        {
            ["title"] = "Nómina", ["period"] = "Periodo", ["employee"] = "Empleado", ["number"] = "Número de empleado",
            ["job"] = "Puesto", ["org"] = "Organización", ["account"] = "Cuenta de abono", ["concept"] = "Concepto", ["amount"] = "Importe",
            ["gross"] = "Total devengado", ["tax"] = "Retención IRPF", ["ss"] = "Seguridad Social", ["net"] = "Líquido a percibir",
            ["issued"] = "Emitida", ["fake"] = "DATOS DE PRUEBA - demo de PeopleHub, no es un documento real",
        },
    };

    static PayslipPdf() => QuestPDF.Settings.License = LicenseType.Community;

    public static string FileName(Payslip p) => $"payslip-{p.PeriodYear}-{p.PeriodMonth:00}.pdf";

    public static byte[] Render(Payslip slip, PayslipPerson person, string locale)
    {
        var lang = locale == "es" ? "es" : "en";
        var t = Texts[lang];
        var culture = CultureInfo.GetCultureInfo(lang == "es" ? "es-ES" : "en-GB");
        string Money(decimal v) => v.ToString("C", NumberFormatFor(culture, slip.Currency));
        var period = new DateTime(slip.PeriodYear, slip.PeriodMonth, 1).ToString("MMMM yyyy", culture);

        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(40);
            page.DefaultTextStyle(x => x.FontSize(10).FontColor(Colors.Grey.Darken4));

            page.Header().Row(row =>
            {
                row.RelativeItem().Column(c =>
                {
                    c.Item().Text("PeopleHub Demo Co").FontSize(14).Bold().FontColor("#0F766E");
                    c.Item().Text(t["fake"]).FontSize(8).FontColor(Colors.Red.Darken2);
                });
                row.ConstantItem(200).AlignRight().Column(c =>
                {
                    c.Item().AlignRight().Text(t["title"]).FontSize(18).Bold();
                    c.Item().AlignRight().Text($"{t["period"]}: {period}");
                });
            });

            page.Content().PaddingVertical(20).Column(col =>
            {
                col.Spacing(12);
                col.Item().Border(1).BorderColor(Colors.Grey.Lighten2).Padding(10).Column(info =>
                {
                    void Line(string label, string? value)
                    {
                        if (!string.IsNullOrEmpty(value))
                        {
                            info.Item().Text(text =>
                            {
                                text.Span($"{label}: ").SemiBold();
                                text.Span(value);
                            });
                        }
                    }

                    Line(t["employee"], person.Name);
                    Line(t["number"], person.EmployeeNumber);
                    Line(t["job"], person.JobTitle);
                    Line(t["org"], person.OrgName);
                    Line(t["account"], person.MaskedIban);
                });

                col.Item().Table(table =>
                {
                    table.ColumnsDefinition(c =>
                    {
                        c.RelativeColumn(3);
                        c.RelativeColumn(1);
                    });

                    table.Header(h =>
                    {
                        h.Cell().BorderBottom(1).PaddingBottom(4).Text(t["concept"]).SemiBold();
                        h.Cell().BorderBottom(1).PaddingBottom(4).AlignRight().Text(t["amount"]).SemiBold();
                    });

                    void Row(string label, decimal value, bool strong = false)
                    {
                        var left = table.Cell().PaddingVertical(4).Text(label);
                        var right = table.Cell().PaddingVertical(4).AlignRight().Text(Money(value));
                        if (strong)
                        {
                            left.Bold();
                            right.Bold();
                        }
                    }

                    Row(t["gross"], slip.Gross);
                    Row(t["tax"], -slip.IncomeTax);
                    Row(t["ss"], -slip.SocialSecurity);
                    Row(t["net"], slip.Net, strong: true);
                });
            });

            page.Footer().Row(row =>
            {
                row.RelativeItem().Text($"{t["issued"]}: {slip.IssuedAt.ToString("d", culture)}").FontSize(8);
                row.RelativeItem().AlignRight().Text(t["fake"]).FontSize(8).FontColor(Colors.Red.Darken2);
            });
        })).GeneratePdf();
    }

    private static NumberFormatInfo NumberFormatFor(CultureInfo culture, string currency)
    {
        var format = (NumberFormatInfo)culture.NumberFormat.Clone();
        format.CurrencySymbol = currency == "EUR" ? "€" : currency;
        return format;
    }
}
