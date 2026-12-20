import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest_all.dart' as tz;
import 'package:timezone/timezone.dart' as tz;
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

final FlutterLocalNotificationsPlugin flutterLocalNotificationsPlugin =
    FlutterLocalNotificationsPlugin();

const String kProductionGuardUrl =
    'https://smart-guard-system-neon.vercel.app/guard/login';

const MethodChannel _dialerChannel =
    MethodChannel('com.sgvs.guard_mobile_app/dialer');

Future<void> _openNativeDialer(String phone) async {
  final cleaned = phone.replaceAll('tel:', '').trim();
  if (cleaned.isEmpty) return;
  try {
    await _dialerChannel.invokeMethod('dialNumber', {'phone': cleaned});
  } catch (e) {
    debugPrint('Native dialer error: $e');
  }
}

Future<void> _initLocalNotifications() async {
  tz.initializeTimeZones();
  try {
    tz.setLocalLocation(tz.getLocation('Asia/Kuala_Lumpur'));
  } catch (_) {}

  const AndroidInitializationSettings initAndroid =
      AndroidInitializationSettings('@mipmap/ic_launcher');

  const InitializationSettings initSettings =
      InitializationSettings(android: initAndroid);

  await flutterLocalNotificationsPlugin.initialize(initSettings);

  final androidPlugin = flutterLocalNotificationsPlugin
      .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
  if (androidPlugin != null) {
    await androidPlugin.requestNotificationsPermission();
  }
}

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await _initLocalNotifications();
  runApp(const SGVSApp());
}

class SGVSApp extends StatelessWidget {
  const SGVSApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SGVS Guard V3',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.light,
        scaffoldBackgroundColor: const Color(0xFFF8FAFC),
        primaryColor: const Color(0xFF0284C7),
        colorScheme: const ColorScheme.light(
          primary: Color(0xFF0284C7),
          secondary: Color(0xFF059669),
          surface: Colors.white,
        ),
      ),
      home: const GuardWebViewScreen(),
    );
  }
}

class GuardWebViewScreen extends StatefulWidget {
  const GuardWebViewScreen({super.key});

  @override
  State<GuardWebViewScreen> createState() => _GuardWebViewScreenState();
}

class _GuardWebViewScreenState extends State<GuardWebViewScreen> {
  late final WebViewController _controller;
  String _serverUrl = kProductionGuardUrl;
  bool _isLoading = true;
  bool _hasError = false;
  String _errorMessage = '';

  @override
  void initState() {
    super.initState();
    _initPermissionsAndWebView();
  }

  void _initPermissionsAndWebView() {
    final WebViewController controller = WebViewController();

    controller
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFFF8FAFC))
      ..addJavaScriptChannel(
        'SGVSAndroidBridge',
        onMessageReceived: (JavaScriptMessage message) {
          _handleBridgeMessage(message.message);
        },
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (NavigationRequest request) {
            if (request.url.startsWith('tel:')) {
              _openNativeDialer(request.url);
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
          onPageStarted: (String url) {
            setState(() {
              _isLoading = true;
              _hasError = false;
            });
          },
          onPageFinished: (String url) {
            setState(() {
              _isLoading = false;
            });
          },
          onWebResourceError: (WebResourceError error) {
            setState(() {
              _isLoading = false;
              _hasError = true;
              _errorMessage = error.description;
            });
          },
        ),
      );

    // Grant WebRTC Camera and Geolocation in Android WebView
    if (controller.platform is AndroidWebViewController) {
      AndroidWebViewController.enableDebugging(false);
      final androidController = controller.platform as AndroidWebViewController;
      androidController.setMediaPlaybackRequiresUserGesture(false);

      androidController.setOnPlatformPermissionRequest((request) {
        request.grant();
      });

      androidController.setGeolocationPermissionsPromptCallbacks(
        onShowPrompt: (request) async {
          return const GeolocationPermissionsResponse(allow: true, retain: true);
        },
      );
    }

    _controller = controller;
    _controller.loadRequest(Uri.parse(_serverUrl));
  }

  Future<void> _handleBridgeMessage(String raw) async {
    try {
      final Map<String, dynamic> data = jsonDecode(raw);
      final String action = data['action']?.toString() ?? '';

      if (action == 'dialNumber') {
        final String phone = data['phone']?.toString() ?? '';
        await _openNativeDialer(phone);
        return;
      }

      if (action == 'cancelShiftReminders') {
        await flutterLocalNotificationsPlugin.cancel(101);
        await flutterLocalNotificationsPlugin.cancel(102);
        return;
      }

      if (action == 'scheduleShiftReminders') {
        final String shiftStart = data['shiftStart']?.toString() ?? '08:00';
        final String shiftEnd = data['shiftEnd']?.toString() ?? '20:00';
        final String postName = data['postName']?.toString() ?? 'Assigned Post';
        final String lang = data['lang']?.toString() ?? 'en';

        await _scheduleDailyShiftAlarms(
          shiftStart: shiftStart,
          shiftEnd: shiftEnd,
          postName: postName,
          lang: lang,
        );
      }
    } catch (e) {
      debugPrint('SGVSAndroidBridge error: $e');
    }
  }

  tz.TZDateTime _nextInstanceOfMinutesOffset(String hhmm, int offsetMinutes) {
    final parts = hhmm.split(':');
    final int hour = int.tryParse(parts.isNotEmpty ? parts[0] : '8') ?? 8;
    final int minute = int.tryParse(parts.length > 1 ? parts[1] : '0') ?? 0;

    final location = tz.getLocation('Asia/Kuala_Lumpur');
    final tz.TZDateTime now = tz.TZDateTime.now(location);

    tz.TZDateTime target = tz.TZDateTime(
      location,
      now.year,
      now.month,
      now.day,
      hour,
      minute,
    ).add(Duration(minutes: offsetMinutes));

    if (target.isBefore(now)) {
      target = target.add(const Duration(days: 1));
    }
    return target;
  }

  Future<void> _scheduleDailyShiftAlarms({
    required String shiftStart,
    required String shiftEnd,
    required String postName,
    required String lang,
  }) async {
    final String shiftLabel = '$shiftStart - $shiftEnd';

    // Localized notification text (EN / BM / Nepali)
    String startTitle = 'Shift Starting Soon';
    String startBody =
        'Your shift ($shiftLabel) at $postName starts in 30 minutes. Clock-in is now open!';
    String endTitle = 'Shift Ending Soon';
    String endBody =
        'Your shift ($shiftLabel) ends in 5 minutes. Clock-out is now open!';

    if (lang == 'ms') {
      startTitle = 'Syif Akan Bermula';
      startBody =
          'Syif anda ($shiftLabel) di $postName bermula dalam 30 minit. Clock-in kini dibuka!';
      endTitle = 'Syif Hampir Tamat';
      endBody =
          'Syif anda ($shiftLabel) tamat dalam 5 minit. Clock-out kini dibuka!';
    } else if (lang == 'ne') {
      startTitle = 'सिफ्ट सुरु हुन लागेको छ';
      startBody =
          'तपाईंको सिफ्ट ($shiftLabel) सुरु हुन ३० मिनेट बाँकी छ। क्लक-इन खुला छ!';
      endTitle = 'सिफ्ट सकिन लागेको छ';
      endBody =
          'तपाईंको सिफ्ट ($shiftLabel) सकिन ५ मिनेट बाँकी छ। क्लक-आउट खुला छ!';
    }

    const AndroidNotificationDetails androidDetails = AndroidNotificationDetails(
      'sgvs_shift_reminders',
      'Shift Reminders',
      channelDescription: 'Reminders 30 minutes before shift start and 5 minutes before shift end',
      importance: Importance.max,
      priority: Priority.high,
      playSound: true,
      enableVibration: true,
    );

    const NotificationDetails notifDetails =
        NotificationDetails(android: androidDetails);

    // 1. Schedule 30 minutes before shift start (daily recurring)
    final tz.TZDateTime startReminderTime =
        _nextInstanceOfMinutesOffset(shiftStart, -30);
    await flutterLocalNotificationsPlugin.cancel(101);
    await flutterLocalNotificationsPlugin.zonedSchedule(
      101,
      startTitle,
      startBody,
      startReminderTime,
      notifDetails,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      uiLocalNotificationDateInterpretation:
          UILocalNotificationDateInterpretation.absoluteTime,
      matchDateTimeComponents: DateTimeComponents.time,
    );

    // 2. Schedule 5 minutes before shift end (daily recurring)
    final tz.TZDateTime endReminderTime =
        _nextInstanceOfMinutesOffset(shiftEnd, -5);
    await flutterLocalNotificationsPlugin.cancel(102);
    await flutterLocalNotificationsPlugin.zonedSchedule(
      102,
      endTitle,
      endBody,
      endReminderTime,
      notifDetails,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      uiLocalNotificationDateInterpretation:
          UILocalNotificationDateInterpretation.absoluteTime,
      matchDateTimeComponents: DateTimeComponents.time,
    );
  }

  void _showChangeServerDialog() {
    final textController = TextEditingController(text: _serverUrl);
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text(
          'Server Configuration',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Production live server URL for SGVS V3:',
              style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: textController,
              style: const TextStyle(fontSize: 13, color: Color(0xFF0F172A)),
              decoration: InputDecoration(
                filled: true,
                fillColor: const Color(0xFFF1F5F9),
                hintText: kProductionGuardUrl,
                hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              children: [
                ActionChip(
                  label: const Text('Live Production (SGVS V3)', style: TextStyle(fontSize: 10)),
                  onPressed: () => textController.text = kProductionGuardUrl,
                ),
              ],
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B))),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0284C7),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            onPressed: () {
              final newUrl = textController.text.trim();
              if (newUrl.isNotEmpty) {
                setState(() {
                  _serverUrl = newUrl;
                });
                _controller.loadRequest(Uri.parse(newUrl));
              }
              Navigator.pop(context);
            },
            child: const Text('Apply & Reload'),
          ),
        ],
      ),
    );
  }

  Widget _buildWebView() {
    if (_controller.platform is AndroidWebViewController) {
      return WebViewWidget.fromPlatformCreationParams(
        params: AndroidWebViewWidgetCreationParams(
          controller: _controller.platform as AndroidWebViewController,
          displayWithHybridComposition: true,
        ),
      );
    }
    return WebViewWidget(controller: _controller);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0.5,
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: const Color(0xFF0284C7).withOpacity(0.12),
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(Icons.security, size: 18, color: Color(0xFF0284C7)),
            ),
            const SizedBox(width: 8),
            const Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'SGVS GUARD V3',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                ),
                Text(
                  'Geofencing & Patrol System',
                  style: TextStyle(fontSize: 9, color: Color(0xFF64748B)),
                ),
              ],
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.settings_outlined, size: 20, color: Color(0xFF64748B)),
            tooltip: 'Server Settings',
            onPressed: _showChangeServerDialog,
          ),
          IconButton(
            icon: const Icon(Icons.refresh, size: 20, color: Color(0xFF64748B)),
            tooltip: 'Reload',
            onPressed: () => _controller.reload(),
          ),
        ],
      ),
      body: Stack(
        children: [
          _buildWebView(),
          if (_isLoading)
            const Center(
              child: CircularProgressIndicator(
                color: Color(0xFF0284C7),
              ),
            ),
          if (_hasError)
            Container(
              color: const Color(0xFFF8FAFC),
              padding: const EdgeInsets.all(24),
              child: Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Icon(Icons.wifi_off, size: 54, color: Color(0xFFF59E0B)),
                    const SizedBox(height: 16),
                    const Text(
                      'Connection Unavailable',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Target URL: $_serverUrl\nPlease ensure your device has internet access.\n($_errorMessage)',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 24),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFF0284C7)),
                          onPressed: _showChangeServerDialog,
                          icon: const Icon(Icons.edit, size: 16),
                          label: const Text('Change URL'),
                        ),
                        const SizedBox(width: 12),
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFF0284C7),
                            foregroundColor: Colors.white,
                          ),
                          onPressed: () => _controller.loadRequest(Uri.parse(_serverUrl)),
                          icon: const Icon(Icons.refresh, size: 16),
                          label: const Text('Retry'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
