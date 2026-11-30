package org.foundyou.app;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.webkit.*;
import android.net.http.SslError;
import android.widget.*;
public final class MainActivity extends Activity {
  private WebView web; private ValueCallback<Uri[]> files;
  private boolean own(Uri u) { return u!=null && "https".equals(u.getScheme()) && Uri.parse(BuildConfig.APP_ORIGIN).getHost().equals(u.getHost()) && (u.getPort()==-1 || u.getPort()==443) && u.getUserInfo()==null; }
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    if(BuildConfig.APP_ORIGIN.contains(".invalid")){TextView text=new TextView(this);text.setText("Configure foundyouOrigin to your deployed HTTPS FoundYou origin, then rebuild. See mobile/README.md.");text.setPadding(32,64,32,32);setContentView(text);return;}
    LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
    LinearLayout bar=new LinearLayout(this);Button back=new Button(this);back.setText("Back");Button home=new Button(this);home.setText("Reports");Button retry=new Button(this);retry.setText("Reload");bar.addView(back);bar.addView(home);bar.addView(retry);layout.addView(bar);
    web=new WebView(this);layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);
    WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setGeolocationEnabled(false);WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
    web.setWebViewClient(new WebViewClient(){
      @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if(!r.isForMainFrame())return false;Uri u=r.getUrl();if(own(u))return false;if("https".equals(u.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}}return true;}
      @Override public void onReceivedSslError(WebView v,SslErrorHandler h,SslError e){h.cancel();Toast.makeText(MainActivity.this,"The website certificate could not be verified.",Toast.LENGTH_LONG).show();}
      @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame())Toast.makeText(MainActivity.this,"Connection unavailable. Reconnect and use Reload.",Toast.LENGTH_LONG).show();}
    });
    web.setWebChromeClient(new WebChromeClient(){@Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams p){if(files!=null)files.onReceiveValue(null);files=callback;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("image/*");i.addCategory(Intent.CATEGORY_OPENABLE);try{startActivityForResult(i,7);return true;}catch(Exception e){files=null;return false;}}});
    back.setOnClickListener(v->{if(web.canGoBack())web.goBack();});home.setOnClickListener(v->web.loadUrl(BuildConfig.APP_ORIGIN+"/account/reports"));retry.setOnClickListener(v->web.reload());web.loadUrl(BuildConfig.APP_ORIGIN+"/account/reports");
  }
  @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==7&&files!=null){Uri u=result==RESULT_OK&&data!=null?data.getData():null;String type=u!=null?getContentResolver().getType(u):null;files.onReceiveValue(u!=null&&"content".equals(u.getScheme())&&type!=null&&type.startsWith("image/")?new Uri[]{u}:null);files=null;}}
  @Override protected void onPause(){super.onPause();CookieManager.getInstance().flush();}
  @Override protected void onDestroy(){if(files!=null)files.onReceiveValue(null);if(web!=null)web.destroy();super.onDestroy();}
}
