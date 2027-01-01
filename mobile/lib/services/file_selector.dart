import 'package:file_picker/file_picker.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

/// Maps WebView `<input type="file">` accept MIME types/extensions to a native FilePicker call.
Future<List<String>> handleAndroidFileSelector(
  FileSelectorParams params,
) async {
  final acceptTypes = params.acceptTypes
      .map((t) => t.trim().toLowerCase())
      .where((t) => t.isNotEmpty)
      .toList();

  FileType fileType = FileType.any;
  List<String>? allowedExtensions;

  if (acceptTypes.isNotEmpty) {
    final onlyImages = acceptTypes.every((t) => t.startsWith('image/'));
    final onlyVideos = acceptTypes.every((t) => t.startsWith('video/'));
    final onlyAudio = acceptTypes.every((t) => t.startsWith('audio/'));
    final onlyExtensions = acceptTypes.every((t) => t.startsWith('.'));

    if (onlyImages) {
      fileType = FileType.image;
    } else if (onlyVideos) {
      fileType = FileType.video;
    } else if (onlyAudio) {
      fileType = FileType.audio;
    } else if (onlyExtensions) {
      fileType = FileType.custom;
      allowedExtensions = acceptTypes
          .map((ext) => ext.replaceFirst('.', ''))
          .where((ext) => ext.isNotEmpty)
          .toList();
      if (allowedExtensions.isEmpty) {
        fileType = FileType.any;
        allowedExtensions = null;
      }
    } else if (acceptTypes.length == 1 && acceptTypes.first == 'application/pdf') {
      fileType = FileType.custom;
      allowedExtensions = ['pdf'];
    }
  }

  try {
    if (params.mode == FileSelectorMode.openMultiple) {
      final files = await FilePicker.pickFiles(
        type: fileType,
        allowedExtensions: allowedExtensions,
      );
      return files
          .map((f) => f.path)
          .whereType<String>()
          .map((p) => Uri.file(p).toString())
          .toList();
    }

    final file = await FilePicker.pickFile(
      type: fileType,
      allowedExtensions: allowedExtensions,
    );
    final path = file?.path;
    if (path == null || path.isEmpty) return <String>[];
    return <String>[Uri.file(path).toString()];
  } catch (_) {
    return <String>[];
  }
}
