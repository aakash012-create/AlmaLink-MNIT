import 'package:almalink_mnit/main.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('AlmaLink MNIT splash renders cleanly', (WidgetTester tester) async {
    await tester.pumpWidget(const AlmaLinkMnitApp());
    await tester.pump();
    expect(find.text('AlmaLink MNIT'), findsOneWidget);
    expect(find.text('Enter Campus Network'), findsOneWidget);
  });
}
